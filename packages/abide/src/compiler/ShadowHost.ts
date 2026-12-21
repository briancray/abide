import { readFileSync, realpathSync, statSync } from 'node:fs' // Bun exposes no sync realpath, stat or file read of its own
import { basename, dirname, resolve } from 'node:path' // Bun exposes no path helpers of its own

import type { SourceFile } from 'typescript/ast'
import {
    API,
    type Printer,
    type Project,
    type Snapshot,
} from 'typescript/async'
import { createFileSystemLayer, serverFS } from 'typescript/fs'

import { belowRoot } from '#server/belowRoot.ts'
import { BRIDGED_FILE, bridgedFileOf } from '#server/bridgedFileOf.ts'
import { buildDirectory } from '#server/buildDirectory.ts'
import { placeOf } from '#server/placement.ts'

import { COMPONENT_MODULE, DIRECT_CALL } from './checkedShadow.ts'
import { CONFIG_DECLARATION } from './configDeclaration.ts'
import type { LoweredFile } from './LoweredFile.ts'
import { nearest } from './nearest.ts'
import { parseAbide } from './parseAbide.ts'
import { CHECKED_SUFFIX, SHADOW_SUFFIX, ShadowMap } from './ShadowMap.ts'
import { SOURCE_SUFFIX } from './splitImports.ts'

// Where every analysis of an app meets the checker. A `.abide` is projected into a SHADOW `.ts` held
// in a virtual filesystem and never written to disk, and TypeScript's own checker is asked about it.
// This holds those files, the snapshots the checker takes of them, and the lowerings an editor's
// questions map their offsets through — and `ask` is the one way a question reaches a project.
//
// The API is the ASYNC one on purpose. `typescript/sync` reads `child.stdout._handle.fd`, which a bun
// child pipe has none of — a FIFO pair stands in and connects. But one `abide check` of the docs app
// sends ~77k requests in ~6.4 s, and a sync call costs what an async one does (~0.15 ms against the
// same file), so answering them one after another is ~11 s of round trips the async channel overlaps.

/** The files a write registered and moved, for the next snapshot to be told. */
export type ShadowEdit = { created: string[]; changed: string[] }

/** The checker process, the virtual files it reads, and the snapshots it holds of them. */
export class ShadowHost {
    private api: API
    /** The `tsconfig` the host was opened on, which a file outside its project is refused by. */
    readonly tsconfig: string
    /**
     * Per checker key, the text the checker reads for a file this host wrote, and the path it
     * was registered under.
     *
     * KEYED AS THE CHECKER KEYS ITS OWN CACHE (`keyOf`), not by the string a caller handed in. On a
     * case-insensitive disk the checker folds `Page.abide.shadow.ts` and `page.abide.shadow.ts` to
     * one file, so a map telling them apart reported the second spelling `created` for a file the
     * checker already held — it read nothing, and answered the second text's reads at the first
     * text's offsets.
     */
    private shadows = new Map<string, { path: string; text: string }>()
    /** The checker's own key for a path: resolved, and case-folded where its host folds case. */
    readonly keyOf: (path: string) => string
    /**
     * Per `.abide` path as the checker keys it (`keyOf`), what a diagnosis last lowered it to.
     *
     * THE ONE THING CARRIED FROM ONE CALL TO ANOTHER, because an editor's hover is a request of
     * its own that arrives after the check that lowered the file, and has to map its offset
     * through the lowering the checker's program holds rather than one made again — and a span in
     * another `.abide` maps back through that file's own.
     */
    private lowerings = new Map<string, LoweredFile>()

    private constructor(
        api: API,
        tsconfig: string,
        keyOf: (path: string) => string,
        root: string,
    ) {
        this.api = api
        this.tsconfig = tsconfig
        this.root = root
        this.opened = `${dirname(tsconfig)}/${SESSION_CONFIG}`
        this.keyOf = keyOf
    }

    /**
     * The project this host opens: the app's tsconfig, with every shadow in `outside` a root.
     *
     * 34.25 — A DEPENDENCY'S `.abide` IS TYPED AS THE APP'S OWN, and its tsconfig's `include` never
     * reaches `node_modules` or a linked package's directory. The host opens a config of its own —
     * served from here, never written — that extends the app's, names those shadows as files, which
     * TypeScript adds to what the base config includes (a linked package's shadow, asked for through
     * the link, is reached no other way), and allows the declaration a package's `exports` is asked
     * for by (`standIn`).
     */
    private readonly opened: string

    /** The shadows of the files outside the app's own, as `opened` names them. */
    private outside = new Set<string>()

    /** Whether the checker has yet to be sent the session config as it stands. */
    private configUnsent = true

    private sessionConfig(): string {
        const config: {
            extends: string
            compilerOptions: Record<string, unknown>
            contentMappers: []
            files?: string[] | undefined
        } = {
            extends: `./${basename(this.tsconfig)}`,
            // A package's `exports` names `./x.abide` exactly, so the checker asks for its
            // declaration as `./x.d.abide.ts` (`standIn`) — and takes the answer only with this.
            compilerOptions: { allowArbitraryExtensions: true },
            // 38.346 — the app's own content mapper is for a checker that is not this one: named
            // here, `.abide` would be a source the checker maps, and never the lowering it asks for
            contentMappers: [],
        }
        // An empty `files` is a config error, and the base's `include` alone is the app.
        if (this.outside.size > 0) config.files = [...this.outside]
        return JSON.stringify(config)
    }

    /**
     * Checked-module paths a stand-in answered for, without the `.abide` being lowered.
     *
     * 38.39 — A `.abide` THIS HOST HAS NOT LOWERED IS STILL A MODULE ANOTHER CAN IMPORT. Its component
     * is typed without what it holds (`COMPONENT_MODULE`) and its `<script module>` exports as written
     * (`moduleBlocksOf`), so an editor checking one page resolves the components it imports without
     * lowering each of them.
     * Remembered, so the lowering that replaces a stand-in is reported as a change to it.
     */
    private stoodIn = new Map<string, string>()

    /** The app's root, real. */
    readonly root: string

    /**
     * The shadow registered at `name`, or at the same file through its directory's real path.
     *
     * 34.25 — A LINKED PACKAGE IS ASKED FOR THROUGH ITS LINK: the checker resolves `kit/x.abide` to
     * `node_modules/kit/x.d.abide.ts` and the re-export there to the shadow beside it, while the
     * shadow is registered where bun resolved the file — the package's real directory.
     */
    private shadowAt(name: string): { path: string; text: string } | undefined {
        const found = this.shadows.get(this.keyOf(name))
        // Only a shadow is registered through a link, so any other name is spared the realpath.
        if (
            found !== undefined ||
            !name.includes('/node_modules/') ||
            !(name.endsWith(SHADOW_SUFFIX) || name.endsWith(CHECKED_SUFFIX))
        )
            return found
        return this.shadows.get(this.keyOf(this.throughLink(name)))
    }

    /** `name` in its package's real directory, where it is under a `node_modules` link. */
    private throughLink(name: string): string {
        if (!name.includes('/node_modules/')) return name
        try {
            return `${realpathSync(dirname(name))}/${basename(name)}`
        } catch {
            return name
        }
    }

    private standIn(name: string): string | undefined {
        const found = standInOf(name)
        if (found === undefined || !isFile(found.source)) return undefined
        // 34.25 — KEYED BY WHERE IT WILL BE WRITTEN, a linked package's real directory, and holding
        // the name the checker asked by, which is the one its cache is told moved.
        if (found.kind === CHECKED_STAND_IN)
            this.stoodIn.set(this.keyOf(this.throughLink(name)), name)
        return found.kind.text(found.source)
    }

    /**
     * Opens a host on the project `tsconfig` configures, for the app at `root` — real, and empty
     * for a host asked about no app's routes.
     */
    static async open(tsconfig: string, root = ''): Promise<ShadowHost> {
        const api = new API({
            cwd: dirname(tsconfig),
            fs: {
                // what this host does not answer for is the disk's — `undefined` would say it is not there
                // WHAT IS COMPUTED WHEN ASKED: a stand-in, and a shadow asked for through a link to its
                // package, which the layer holds under the real directory alone. Everything known
                // before it is asked for — a shadow, the session config — goes in the layer.
                readFile: (name) =>
                    host.shadowAt(name)?.text ??
                    host.standIn(name) ??
                    serverFS.useOS,
                fileExists: (name) =>
                    host.shadowAt(name) !== undefined ||
                    host.standIn(name) !== undefined
                        ? true
                        : serverFS.useOS,
                getAccessibleEntries: (directory) => {
                    host.listed.add(host.keyOf(directory))
                    return serverFS.useOS
                },
                directoryExists: serverFS.useOS,
                realpath: serverFS.useOS,
                stat: serverFS.useOS,
                writeFile: serverFS.useOS,
                removeFile: serverFS.useOS,
            },
        })
        // Whether the host folds case is the checker process's answer to `initialize`, which the
        // first request waits on — so the key is the checker's own rather than a second guess at the
        // disk that could disagree with it.
        await api.getDefaultFormatCodeSettings()
        const cwd = dirname(tsconfig)
        const host = new ShadowHost(
            api,
            tsconfig,
            (path) => api.getCanonicalFileName(resolve(cwd, path)),
            root,
        )
        host.trackRequests()
        // 27.13 — WHAT A CHECK WROTE LAST IS NEVER READ: an app's tsconfig includes it, and a field
        // it still declares at a type the defaults no longer return is a second declaration of one
        // the shadows declare now. Registered before any snapshot, so none reads the disk's.
        if (root !== '')
            host.write(
                host.canonical(`${buildDirectory(root)}/${CONFIG_DECLARATION}`),
                'export {}\n',
                { created: [], changed: [] },
            )
        return host
    }

    /**
     * The project as of the last snapshot, so a question asked after another shares its snapshot
     * rather than taking a second one.
     */
    private latest: Project | undefined = undefined
    private latestSnapshot: Snapshot | undefined = undefined

    /**
     * Snapshots a later one replaced, released once no call is in flight (`hold`).
     *
     * THE CHECKER PROCESS KEEPS EVERY SNAPSHOT UNTIL IT IS RELEASED — `snapshot.update` releases
     * nothing — and each holds a whole program and checker. Dropped unreleased, a kept session grew
     * without bound: an `abide lsp` checker reached 59 GB in two hours of watcher-driven snapshots.
     * Released the moment it is replaced, a question still being answered over it throws, so the
     * release waits for the last call out.
     */
    private retired: Snapshot[] = []
    private inFlight = 0

    /**
     * Marks a call in flight until the returned value is disposed (`using`); the last one out
     * releases what was retired meanwhile. `ask` holds for as long as its question runs.
     */
    hold(): Disposable {
        this.inFlight += 1
        return {
            [Symbol.dispose]: () => {
                this.inFlight -= 1
                if (this.inFlight === 0) this.releaseRetired()
            },
        }
    }

    private retire(snapshot: Snapshot): void {
        this.retired.push(snapshot)
        if (this.inFlight === 0) this.releaseRetired()
    }

    private releaseRetired(): void {
        for (const snapshot of this.retired) {
            // A process that has stopped answering rejects the release, and dies with what it held.
            void snapshot.dispose().catch(() => {})
        }
        this.retired = []
    }

    /**
     * Requests sent and not yet answered, which `close` lets finish before ending the connection.
     *
     * A COMPILE THAT THROWS LEAVES REQUESTS IN FLIGHT: a step sends one, awaits another, and the
     * second throws before the first is awaited. Ended under them, each rejects inside an async
     * function whose promise nobody holds any more — an unhandled rejection, and one parse error
     * took `abide dev` down with 750 of them. The process is still answering, so let them land.
     * A release is one of them, and ended under it is a write after end.
     */
    private unanswered = new Set<Promise<unknown>>()

    /** Counts every request the API client sends into `unanswered` until it is answered. */
    trackRequests(): void {
        const client = (
            this.api as unknown as {
                client: Record<
                    string,
                    | ((method: string, params: unknown) => Promise<unknown>)
                    | undefined
                >
            }
        ).client
        // `apiRequest` for a JSON answer, `apiRequestBinary` for a source file's encoded tree.
        for (const name of ['apiRequest', 'apiRequestBinary']) {
            const send = client[name]
            if (typeof send !== 'function')
                throw new Error(
                    `abide: the TypeScript API no longer sends through \`client.${name}\`, so closing the checker cannot wait on the requests in flight.`,
                )
            client[name] = (method, params) => {
                const sent = send.call(client, method, params)
                this.unanswered.add(sent)
                void sent.then(
                    () => this.unanswered.delete(sent),
                    () => this.unanswered.delete(sent),
                )
                return sent
            }
        }
    }

    /**
     * Paths edited or deleted on disk since the last snapshot, or `everything`.
     *
     * WHAT THE AUTHOR CHANGED ON DISK since the last snapshot, for a host kept across compiles
     * (`abide dev`). The checker caches every file it has read and is told only about the shadows
     * this class writes, so an edit to a module a page imports answered with the type it had when
     * the host opened: a name made reactive in a `.ts` stayed static, and a handler exported
     * since was not there. `everything` is the edit nobody could name, and drops the whole cache.
     */
    private edits = { present: [] as string[], deleted: [] as string[] }
    private everything = false

    /**
     * How many snapshots this host has taken.
     *
     * SNAPSHOTS TAKEN, and it is a counter rather than a timing because that is the only form of
     * this claim that survives a loaded machine. One per build is the contract; one per FILE is
     * the shape that made the checker 99.8% of compile time, and it reports the same answers.
     */
    snapshots = 0

    /**
     * Records the paths a watcher saw move, for the next snapshot to invalidate.
     *
     * THE PATHS A WATCHER SAW MOVE, or `undefined` where it saw a move and could not say where.
     * A file that is there is reported CREATED AND CHANGED: `changed` alone leaves a new file out
     * of the project's root set (a `.d.ts` nothing imports is never read), and `created` alone
     * leaves an edited file's cached text in place. A directory is dropped wholesale, because the
     * checker is not told what was under it.
     */
    edited(paths: string[] | undefined): void {
        if (paths === undefined) {
            this.everything = true
            return
        }
        for (const path of paths) {
            let directory: boolean
            try {
                directory = statSync(path).isDirectory()
            } catch {
                this.edits.deleted.push(path)
                // AND EVERY FILE A STAND-IN ANSWERED FOR IT, which the checker cached as files: an
                // import of it kept resolving to what it stood in as.
                for (const kind of STAND_INS) {
                    const standIn = kind.nameOf(path)
                    if (standIn !== undefined) this.edits.deleted.push(standIn)
                }
                // A `.abide` that is gone takes its shadows with it, or the checker keeps a page
                // nobody has as a root of the project for the rest of the session — and a page
                // importing it goes on reading the props its checked module declared.
                const gone = this.keyOf(path)
                for (const [key, shadow] of this.shadows)
                    if (
                        ShadowMap.isShadowOf(key, gone) ||
                        key.startsWith(`${gone}/`)
                    ) {
                        this.shadows.delete(key)
                        this.unsent.delete(key)
                        this.removed.push(shadow.path)
                        this.edits.deleted.push(shadow.path)
                    }
                continue
            }
            // A FILE IN A DIRECTORY THE CHECKER HAS NEVER LISTED is a directory move the watcher
            // reported as the file alone — a save that creates `late/` and the page in it
            // at once — and the listing it already holds of the parent does not have it.
            if (directory || !this.listed.has(this.keyOf(dirname(path))))
                this.everything = true
            else this.edits.present.push(path)
        }
    }

    /** Every directory the checker has listed, as the checker keys it. */
    private listed = new Set<string>()

    /**
     * Per checker key, a shadow written since the last snapshot, and the shadows deleted since —
     * sent with it as a layer over the disk.
     *
     * A LAYER IS KEPT BY EVERY SNAPSHOT AFTER IT, so only what moved is sent, and only a layer's
     * `removedPaths` takes a file out of it. A deleted notification HIDES one until the next notice
     * to reach its path — an `invalidateAll` is one — and it is back as a root, since a layer's files
     * join their directory's listing: a deleted page was checked again after an edit nobody named.
     */
    private unsent = new Map<string, { path: string; text: string }>()
    private removed: string[] = []

    /**
     * ONE SNAPSHOT TAKES EVERY EDIT WITH IT: the shadows written for it and whatever moved on disk.
     */
    private async snapshot(
        created: string[],
        changed: string[],
    ): Promise<Project | undefined> {
        const edits = this.edits
        const everything = this.everything
        this.edits = { present: [], deleted: [] }
        this.everything = false
        this.snapshots += 1
        // AN EDIT NOBODY COULD NAME DROPS THE CACHE, and the files created with it are still named
        // after it: a dropped cache re-reads what the project already listed, and a shadow written
        // for a page in a directory it never listed is not among them.
        let base = this.latestSnapshot
        if (everything && base !== undefined) {
            const dropped = await base.update({
                openProjects: [this.opened],
                fileNotifications: { invalidateAll: true },
            })
            this.retire(base)
            this.latestSnapshot = base = dropped
        }
        const fileNotifications = {
            created: [...created, ...edits.present],
            changed: [...changed, ...edits.present],
            deleted: edits.deleted,
        }
        // THE PROJECT IS OPENED AGAIN AT EVERY UPDATE: a project's roots are read as it opens, and
        // an update that only notifies leaves a shadow written since out of them, however it is told.
        const entries: (readonly [string, string])[] = []
        for (const shadow of this.unsent.values())
            entries.push([shadow.path, shadow.text])
        if (this.configUnsent) entries.push([this.opened, this.sessionConfig()])
        const params = {
            openProjects: [this.opened],
            fileNotifications,
            fileSystem:
                entries.length === 0 && this.removed.length === 0
                    ? undefined
                    : createFileSystemLayer(entries, {
                          removedPaths: this.removed,
                      }),
        }
        this.unsent = new Map()
        this.configUnsent = false
        this.removed = []
        const snapshot =
            base === undefined
                ? await this.api.createSnapshot(params)
                : await base.update(params)
        if (this.latestSnapshot !== undefined) this.retire(this.latestSnapshot)
        this.latestSnapshot = snapshot
        // BY NAME: a snapshot holds every project it opened, the session's among them, in no set order
        this.latest = snapshot.getConfiguredProject(this.opened)
        return this.latest
    }

    /** Whether the last snapshot still answers: there is one, and nothing has moved since. */
    private get current(): boolean {
        return (
            this.latest !== undefined &&
            !this.everything &&
            this.edits.present.length === 0 &&
            this.edits.deleted.length === 0
        )
    }

    private async currentProject(
        created: string[],
        changed: string[],
    ): Promise<Project | undefined> {
        return created.length === 0 && changed.length === 0 && this.current
            ? this.latest
            : await this.snapshot(created, changed)
    }

    /**
     * 34.25, 23.19 — where `source` is a dependency's file, makes `path` — it, or what it lowers to
     * — a root of the opened config, telling `edit` the config moved where it was not one already.
     * The app's own is a root already: telling the config it moved reloads the project.
     */
    openOutside(source: string, path: string, edit: ShadowEdit): void {
        if (placeOf(belowRoot(this.root, source)) !== 'dependency') return
        if (this.outside.has(path)) return
        this.outside.add(path)
        this.configUnsent = true
        if (!edit.changed.includes(this.opened)) edit.changed.push(this.opened)
    }

    /**
     * `question` asked of the project, held until it is answered — or `undefined` where the checker
     * opened none.
     *
     * THE ONE WAY A QUESTION REACHES THE CHECKER. The project is the one `edit` moves to — the last
     * snapshot where nothing moved since — or, `latest`, the last snapshot as it stands: an editor's
     * question is asked of the program its check registered, whatever a watcher heard since.
     *
     * THE SNAPSHOT IS THE HOST'S, AND A QUESTION IS ANY MODULE'S: what a handler declares
     * (`declaredExports`) is asked of the same snapshot the reads were, taken only where something
     * moved since. 23.19 — a module of `modules` a mount places is a package's, which the app's
     * `include` does not reach: it is made a root, as a mounted `.abide`'s shadow is.
     */
    async ask<Answer>(
        question: (project: Project) => Promise<Answer>,
        asking: {
            edit?: ShadowEdit | undefined
            modules?: readonly string[] | undefined
            latest?: boolean | undefined
        } = {},
    ): Promise<Answer | undefined> {
        using _held = this.hold()
        const project = asking.latest
            ? this.latest
            : await this.projectWith(
                  asking.modules ?? [],
                  asking.edit ?? { created: [], changed: [] },
              )
        return project === undefined ? undefined : await question(project)
    }

    /**
     * What `question` answers of the project as it stands with `path` reading `text` — a file asked
     * about once and kept by nothing: the checker branches a snapshot for it and drops the branch,
     * so no later snapshot holds it as a root.
     */
    async askWith<Answer>(
        path: string,
        text: string,
        question: (project: Project) => Promise<Answer>,
    ): Promise<Answer | undefined> {
        using _held = this.hold()
        if ((await this.currentProject([], [])) === undefined) return undefined
        const base = this.latestSnapshot
        if (base === undefined) return undefined
        let answer: Answer | undefined
        await this.api.runWithTemporaryFileUpdate(
            base,
            path,
            text,
            async (branch) => {
                const project = branch.getConfiguredProject(this.opened)
                if (project !== undefined) answer = await question(project)
            },
        )
        return answer
    }

    private async projectWith(
        modules: readonly string[],
        edit: ShadowEdit,
    ): Promise<Project | undefined> {
        for (const path of modules) {
            const canonical = this.canonical(path)
            this.openOutside(canonical, canonical, edit)
        }
        const project = await this.currentProject(edit.created, edit.changed)
        if (project === undefined || modules.length === 0) return project
        // A KEPT HOST HEARS OF A FILE ONLY AS A WATCHER REPORTS IT, and one saved into a
        // directory made since the last snapshot is reported as the directory: it is no root yet,
        // and is told to the next snapshot as created.
        const found = await Promise.all(
            modules.map((path) => project.program.getSourceFile(path)),
        )
        const missing: string[] = []
        for (let at = 0; at < modules.length; at += 1)
            if (found[at] === undefined) missing.push(modules[at] as string)
        return missing.length === 0
            ? project
            : await this.currentProject(missing, [...missing])
    }

    /**
     * The checker's tree of `path` in `project`, or a refusal naming `file` — the one the author
     * wrote — and what cannot be done without it.
     *
     * The file has to be INSIDE the opened project or the checker never reads it. Refusing loudly
     * rather than answering nothing: no reads is a file whose every name lowers as written, which
     * renders `[object Object]` where a value was due — a wrong page, with nothing about it saying
     * so — and no exports is a handler that never answers.
     */
    async sourceFile(
        project: Project,
        path: string,
        file: string,
        unanswered: string,
    ): Promise<SourceFile> {
        const sourceFile = await project.program.getSourceFile(path)
        if (sourceFile === undefined)
            throw new Error(
                `abide: ${file} is not inside the project ${this.tsconfig}, so ${unanswered}. Give the app a tsconfig whose include reaches it.`,
            )
        return sourceFile
    }

    /**
     * THE APP'S SOURCE the checker holds as roots: under `within`, and neither a dependency nor a
     * declaration file — what the build serves, and so what its lints walk (`appLints`).
     */
    rootsUnder(project: Project, within: string): string[] {
        const root = `${this.canonical(within)}/`
        const roots: string[] = []
        for (const path of project.program.getRootFileNames()) {
            const canonical = this.canonical(path)
            if (
                canonical.startsWith(root) &&
                !(isStandIn(path) && !this.holds(path)) &&
                !path.includes('/node_modules/') &&
                !path.endsWith('.d.ts')
            )
                roots.push(canonical)
        }
        return roots
    }

    /**
     * 38.203, 38.204 — THE APP'S OWN FILES the checker holds as roots: every one in the package the app at
     * `appRoot` is part of — its tests, its scripts and its browser specs as well as its source —
     * and neither in a package nested inside it, a dependency, nor — save where `declarations` asks —
     * a declaration file. THE PACKAGE,
     * NOT THE TSCONFIG'S DIRECTORY, which may be a whole workspace's. Resolved against the
     * tsconfig's directory; a caller asking `holds` keys it.
     */
    packageRoots(
        project: Project,
        appRoot: string,
        declarations = false,
    ): string[] {
        const found = nearest(this.canonical(appRoot), 'package.json')
        const own =
            found === undefined ? this.canonical(appRoot) : dirname(found)
        const roots: string[] = []
        // A directory's nearest package, asked once per directory.
        const owners = new Map<string, string | undefined>()
        for (const path of project.program.getRootFileNames()) {
            const canonical = this.canonical(path)
            if (
                !canonical.startsWith(`${own}/`) ||
                (isStandIn(path) && !this.holds(path)) ||
                path.includes('/node_modules/') ||
                (!declarations && path.endsWith('.d.ts'))
            )
                continue
            const directory = dirname(canonical)
            let owner = owners.get(directory)
            if (!owners.has(directory)) {
                const manifest = nearest(directory, 'package.json')
                owner = manifest === undefined ? undefined : dirname(manifest)
                owners.set(directory, owner)
            }
            if (owner === own) roots.push(canonical)
        }
        return roots
    }

    /**
     * A relative path from the checker is relative to the API's own cwd, which is the tsconfig's
     * directory rather than the process's.
     */
    canonical(path: string): string {
        return resolve(dirname(this.tsconfig), path)
    }

    /**
     * Where the checker holds a `.abide`'s projection, once its reads have registered it.
     *
     * 16.70 — what a `<script server>` binds is read off it as a `.ts` module's exports are.
     */
    projectionOf(abidePath: string): string {
        return `${this.canonical(abidePath)}${SHADOW_SUFFIX}`
    }

    /** What prints a node the checker built — a signature declaration, for one. */
    get printer(): Printer {
        return this.api.printer
    }

    /** Whether the checker reads `path` out of this host rather than off the disk. */
    holds(path: string): boolean {
        return this.shadows.has(this.keyOf(path))
    }

    /**
     * A file the checker reads out of this host, reported to `edit` only when it is new, its text
     * moved, or a stand-in answered for it until now.
     *
     * A file STAYS registered for the life of the host and the snapshot is told it changed.
     * Deleting and re-adding under the same path does not invalidate the source-file cache, and the
     * checker then answers about the PREVIOUS file at these offsets — right-looking types for the
     * wrong names, with nothing to say so.
     */
    write(path: string, text: string, edit: ShadowEdit): void {
        const key = this.keyOf(path)
        const previous = this.shadows.get(key)
        const asked = this.stoodIn.get(key)
        this.stoodIn.delete(key)
        if (previous === undefined) edit.created.push(path)
        if (
            asked !== undefined ||
            (previous !== undefined && previous.text !== text)
        )
            edit.changed.push(path)
        if (asked !== undefined && asked !== path) edit.changed.push(asked)
        const shadow = { path, text }
        this.shadows.set(key, shadow)
        if (previous?.text !== text || asked !== undefined) {
            this.unsent.set(key, shadow)
            // deleted and written again before a snapshot is a file the layer adds, not one it removes
            this.removed = this.removed.filter((removed) => removed !== path)
        }
    }

    /** The lowering a diagnosis last registered for the `.abide` at `path`, whatever its text. */
    lowered(path: string): LoweredFile | undefined {
        return this.lowerings.get(this.keyOf(path))
    }

    /** Keeps `lowered` as its file's lowering, for the questions asked of it later. */
    keep(lowered: LoweredFile): void {
        this.lowerings.set(this.keyOf(lowered.map.abidePath), lowered)
    }

    /**
     * Closes the checker, and ends its process.
     *
     * KILLED, NOT LEFT TO END ITSELF. The API's own close only ends the process's stdin, and a
     * `tsgo` that does not read the end of it lives on with this process's stderr in hand — one
     * outlived its build by eight hours, and anything reading that build's stderr to its end
     * (`abide build 2>&1 | tee`, a test's pipe) waits as long. The API holds the process on a
     * private field and forgets it as it closes, so it is taken first; `typeSession.test.ts` gates
     * that the field is still where this reads it.
     *
     * THE CLIENT IS CLOSED, NOT THE API: the API's close first asks the process to drop each
     * snapshot, and one that has stopped answering never settles it. The client's asks nothing —
     * it ends the connection, which rejects what was in flight — and the snapshots die with the
     * process.
     */
    async close(): Promise<void> {
        const client = (
            this.api as unknown as {
                client: {
                    process?: { kill(): boolean } | undefined
                    close(): Promise<void>
                }
            }
        ).client
        const child = client.process
        // Bounded, for a process that has stopped answering.
        if (this.unanswered.size > 0)
            await Promise.race([
                Promise.allSettled(this.unanswered),
                Bun.sleep(UNANSWERED_GRACE_MS),
            ])
        await client.close()
        child?.kill()
    }
}

// How long `close` waits on requests in flight before ending the connection under them.
const UNANSWERED_GRACE_MS = 1000

/**
 * 34.33 — THE `<script module>` BLOCKS OF A `.abide` NOTHING HAS LOWERED, which a stand-in exports
 * beside its component. What they export is what another file imports by name, and a stand-in without
 * them typed such an import `any` — which `reactiveReads` vouches for as nothing, so a `Reactive` read
 * by name in the importing file was handed over unread. A module block is plain module code, at the
 * checked module's own path, so it stands in as written. `''` where the file does not parse.
 */
function moduleBlocksOf(path: string): string {
    try {
        const modules = parseAbide(readFileSync(path, 'utf8')).modules
        return modules.length === 0 ? '' : `${modules.join('\n')}\n`
    } catch {
        return ''
    }
}

// Beside the app's tsconfig, so `extends` and every path in it resolve as they would from there.
const SESSION_CONFIG = 'tsconfig.abide-session.json'

/**
 * A NAME THIS HOST STANDS IN FOR, which the checker reads as a file and the disk never holds: what
 * it is named for the file it stands in for, and what the checker reads there. One table answers the
 * checker (`standIn`), tells a stand-in among the program's roots (`isStandIn`) and names what a
 * deleted file takes with it (`edited`), so no kind is answered and then left out of the other two.
 */
type StandIn = {
    /** The file `name` stands in for, where `name` is this kind's. */
    sourceOf(name: string): string | undefined
    /** This kind's name for `source`, where `source` has one. */
    nameOf(source: string): string | undefined
    /** What the checker reads in place of `source`. */
    text(source: string): string | undefined
}

/** A kind named by a suffix on the file it stands in for, that `accepts` alone has one. */
function suffixed(
    suffix: string,
    accepts: (source: string) => boolean,
    text: (source: string) => string | undefined,
): StandIn {
    return {
        sourceOf: (name) => {
            if (!name.endsWith(suffix)) return undefined
            const source = name.slice(0, -suffix.length)
            return accepts(source) ? source : undefined
        },
        nameOf: (source) =>
            accepts(source) ? `${source}${suffix}` : undefined,
        text,
    }
}

const isAbide = (source: string) => source.endsWith('.abide')

/**
 * 34.33 — WHAT A `.abide` EXPORTS, to anything importing it: the component its checked module
 * declares, as a direct call takes it (38.202), and what its `<script module>` exports by name. A
 * STAR rather than the names, so this text is the path's alone and never stale beside an edit —
 * which also carries the scaffolding's own exports (`DIRECT_CALL`, 16.70's), each under a `__` name
 * no author writes.
 */
function abideExports(source: string): string {
    const checked = `./${basename(source)}${CHECKED_SUFFIX.slice(0, -'.ts'.length)}`
    return `export { ${DIRECT_CALL} as default } from '${checked}'
export * from '${checked}'
`
}

const CHECKED_STAND_IN = suffixed(
    CHECKED_SUFFIX,
    isAbide,
    (source) => `${moduleBlocksOf(source)}${COMPONENT_MODULE}`,
)

const STAND_INS: readonly StandIn[] = [
    // 38.251, 38.312 — a `.swift` or `.rs` import is typed by the declaration its package's last
    // build wrote.
    suffixed(
        '.d.ts',
        (source) => BRIDGED_FILE.test(source),
        (source) => {
            const file = bridgedFileOf(source)
            return file instanceof Error ? undefined : file.declaration
        },
    ),
    // 34.21 — a file imported as text is its text, which the projection names apart.
    suffixed(
        `${SOURCE_SUFFIX}.d.ts`,
        () => true,
        () => 'declare const text: string\nexport default text\n',
    ),
    // The checker resolves `./x.abide` by trying `./x.abide.d.ts`.
    suffixed('.d.ts', isAbide, abideExports),
    // 34.25 — AND THROUGH A PACKAGE'S `exports`, which the checker follows to the exact file and so
    // asks for the arbitrary extension's declaration, `./x.d.abide.ts`, instead.
    {
        sourceOf: (name) =>
            name.endsWith('.d.abide.ts')
                ? `${name.slice(0, -'.d.abide.ts'.length)}.abide`
                : undefined,
        nameOf: (source) =>
            isAbide(source)
                ? `${source.slice(0, -'.abide'.length)}.d.abide.ts`
                : undefined,
        text: abideExports,
    },
    // A projection not registered — a file with nothing to read, or one this host has not projected
    // yet — exports nothing, so the declaration above always resolves.
    suffixed(SHADOW_SUFFIX, isAbide, () => 'export {}\n'),
    CHECKED_STAND_IN,
]

/** The kind `name` is a stand-in of, and the file it stands in for. */
function standInOf(
    name: string,
): { kind: StandIn; source: string } | undefined {
    for (const kind of STAND_INS) {
        const source = kind.sourceOf(name)
        if (source !== undefined) return { kind, source }
    }
    return undefined
}

/**
 * Whether the checker reads `path` from what this host stands in for, never off the disk — a root of
 * the program under 7.1, which lists a declaration it resolved an import to beside the files the
 * config includes.
 */
function isStandIn(path: string): boolean {
    return standInOf(path) !== undefined
}

function isFile(path: string): boolean {
    try {
        return statSync(path).isFile()
    } catch {
        return false
    }
}

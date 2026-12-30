import { realpathSync } from 'node:fs' // bun exposes no sync realpath of its own
import { dirname, posix } from 'node:path' // bun exposes no path helpers of its own

import {
    type Compilation,
    type CompiledFile,
    resolvedFile,
} from '#server/abideModules.ts'
import { buildsOf, defaultBuild } from '#server/buildsOf.ts'
import { CLIENT_ENTRY } from '#server/CLIENT_BUILD.ts'
import { COMPONENT_QUERY, ELSEWHERE_SUFFIX } from '#server/MODULE_QUERIES.ts'
import type { Mount } from '#server/mountHandlers.ts'
import { platformOf } from '#server/placement.ts'
import { ROUTES_TABLE, SERVER_TABLE } from '#server/TABLES.ts'
import { VIRTUAL_DIRECTORY } from '#server/VIRTUAL_DIRECTORY.ts'
import { CLIENT_ADDRESS } from '#shared/ADDRESSES.ts'
import { type Build, isNativeBuild } from '#shared/BUILDS.ts'
import { launcherFile } from '#shared/NATIVE_FILES.ts'
import { SOURCE_MEMBERS } from '#shared/SOURCE_MEMBERS.ts'
import { ROUTING_SPECIFIER, WIRE_SPECIFIER } from '#shared/SPECIFIERS.ts'

import {
    type AppLayout,
    appLayout,
    type AppRoute,
    type PlacedSource,
    shapeOf,
} from './appLayout.ts'
import { classDirectiveNames } from './classDirectiveNames.ts'
import { abideImportsOf } from './componentGraph.ts'
import type { DerivedHandlers } from './DerivedHandlers.ts'
import { type Diagnosis, Diagnostics } from './Diagnostics.ts'
import { emitSource } from './emitSource.ts'
import { handlersUnder } from './handlersUnder.ts'
import { isAbideSpecifier } from './hookCalls.ts'
import { modulesWithFences } from './modulesWithFences.ts'
import { nearest } from './nearest.ts'
import { projectShadow } from './projectShadow.ts'
import {
    type ParsedFiles,
    type ParsedSource,
    type ReadSource,
    readSources,
} from './readSources.ts'
import type { Resolve } from './resolverIn.ts'
import { respecified } from './splitImports.ts'
import { TypeSession } from './TypeSession.ts'
import { writeDefaultProject } from './writeDefaultProject.ts'

// AN APP'S `.abide` SOURCES, COMPILED — every file keyed by its path below the root, and loaded
// there through its `?component` face (`abideModules`). Nothing here touches the output directory:
// `abide build` writes what this hands back and `abide dev` keeps it in memory (38.16), and the two
// commands serving different markup from the same sources is exactly what one compile in two sinks
// makes impossible.

/** An app's compiled output: every file and table (`Compilation`), its routes, and its warnings. */
export type CompiledApp = Compilation & {
    routes: AppRoute[]
    /** Every handler, where it is mounted. 16.2. */
    mounts: Mount[]
    /** How many `.abide` files were read, which is what the commands report. */
    sources: number
    /** What the compiler has to say that does not stop the build, on the `.abide` line. */
    warnings: Diagnosis[]
    /** Every public file's source path to its address, as `appFiles` read them. 36.10. */
    published: Map<string, string>
    /**
     * 38.82 — whether the build carries a `src/macos/launcher.abide` that paints: one of its script
     * blocks alone keeps the built-in page, and what its `onLauncher` answers is filed by the boot
     * (37.1).
     */
    launcherPaints: boolean
    /** 38.381 — whether a file of the build files `allowUpdate`. */
    filesUpdate: boolean
}

/**
 * The checker an app is typed with, kept open across compiles where the caller holds it.
 *
 * `abide build` opens one for its one compile; `abide dev` and `abide lsp` keep one for as long as
 * they run, because spawning it is most of what a compile costs — and a kept checker answers from
 * the text it cached, so each is told what its watcher saw move.
 */
export type AppChecker = {
    session: TypeSession
    /** The app's root, real — every path a checker is asked about is spelled under it. */
    root: string
    /**
     * Records a path a watcher saw move, or `undefined` for a move it could not place.
     *
     * Held until `current`.
     */
    saw: (path: string | undefined) => void
    /**
     * The app, laid out (`appLayout`) as `build` carries it, the one `defaultBuild` names where none
     * is given — kept until `saw` hears anything move, so a check asked again and again while an
     * editor types re-reads nothing on disk.
     */
    layout: (build?: Build) => Promise<AppLayout>
    /**
     * Whether the project it was opened on is still the app's; if so, flushes what `saw` held.
     *
     * The same nearest tsconfig and package.json, neither touched since. Asked rather than heard,
     * because either can sit above the watched root — the dogfood's do — and either changes what
     * every file resolves to. Where it is, the session is told every move `saw` held
     * (`ShadowHost.edited`); where it is not, `KeptChecker` opens another.
     */
    current: () => boolean
    close: () => Promise<void>
}

/**
 * Opens the checker for the app at `appRoot`, on a default tsconfig where it has none (38.30).
 *
 * AT ITS REAL PATH, which is the one bun resolves every import to: an editor holding the app
 * through a link (`/tmp` is one on macOS) is spelled back at its own edge (`serveLanguage`).
 */
export async function openChecker(appRoot: string): Promise<AppChecker> {
    const root = realpathSync(appRoot)
    // Where the app has no tsconfig it is typed against a default one (38.30), so every app is
    // read by the same compiler.
    const found = nearest(root, 'tsconfig.json')
    const opened = projectFiles(root)
    const project =
        found === undefined
            ? await writeDefaultProject(root)
            : { tsconfig: found, remove: async (): Promise<void> => {} }
    const session = await TypeSession.open(project.tsconfig, root)
    const moved = new Set<string>()
    let movedSomewhere = false
    const layouts = new Map<Build, Promise<AppLayout>>()
    // A move drops every layout and one file's parse, so a save parses the file it wrote and no other.
    const parsed: ParsedFiles = new Map()
    return {
        session,
        root,
        saw: (path) => {
            layouts.clear()
            if (path === undefined) movedSomewhere = true
            else {
                moved.add(path)
                parsed.delete(path)
            }
        },
        layout: (build = defaultBuild(root)) => {
            let layout = layouts.get(build)
            if (layout === undefined) {
                layout = appLayout(root, build, parsed).catch(
                    (thrown: unknown) => {
                        layouts.delete(build)
                        throw thrown
                    },
                )
                layouts.set(build, layout)
            }
            return layout
        },
        current: () => {
            if (projectFiles(root) !== opened) return false
            if (movedSomewhere || moved.size > 0)
                session.edited(movedSomewhere ? undefined : [...moved])
            moved.clear()
            movedSomewhere = false
            return true
        },
        close: async () => {
            await session.close()
            await project.remove()
        },
    }
}

/**
 * 30.26 — EVERY ADDRESS A LINK MAY NAME IN ANY BUILD OF THE APP, and the routes that narrow their
 * params: one build's `url` names another build's page, so each build's pass is held to the union of
 * every build's layout — which the checker keeps, so a second build's pass lays out nothing new.
 */
export async function linkableIn(
    checker: AppChecker,
): Promise<Pick<AppLayout, 'addresses' | 'routes'>> {
    const layouts = await Promise.all(
        buildsOf(checker.root).map((build) => checker.layout(build)),
    )
    if (layouts.length === 1) return layouts[0] as AppLayout
    const addresses = new Set<string>()
    const routes: AppRoute[] = []
    for (const layout of layouts) {
        for (const address of layout.addresses) addresses.add(address)
        routes.push(...layout.routes)
    }
    return { addresses: [...addresses].sort(), routes }
}

/** The nearest tsconfig and package.json, each with when it was last written, as one string. */
function projectFiles(root: string): string {
    let files = ''
    for (const name of ['tsconfig.json', 'package.json']) {
        const path = nearest(root, name)
        files += `${path}:${path === undefined ? 0 : Bun.file(path).lastModified}\n`
    }
    return files
}

/**
 * The `Compilation` alone out of `app`, which is what is written to disk and served: the rest of a
 * compiled app is the commands' to read.
 */
export function compilationOf(app: CompiledApp): Compilation {
    return {
        files: app.files,
        rpcFiles: app.rpcFiles,
        modules: app.modules,
        tables: app.tables,
        workers: app.workers,
        classes: app.classes,
        build: app.build,
    }
}

/**
 * Compiles every `.abide` source and handler of the app at `appRoot` (`Compilation`), stopping at
 * the first thing it refuses.
 *
 * `kept` is a checker the caller holds across compiles and closes itself; `build` is the build made,
 * the one `defaultBuild` names where none is given (42.23).
 */
export async function compileApp(
    appRoot: string,
    kept?: AppChecker,
    build?: Build,
): Promise<CompiledApp> {
    return (await compiled(appRoot, kept, false, build)).app
}

/**
 * The app at `appRoot` compiled — THE ONE PIPELINE `abide build` and `abide check` both run, the
 * layout, the reads, the lints and the emit, differing only in what a refusal does (`Diagnostics`) and
 * in what is checked beside: a build stops at the first refusal, and a check (`checking`) reports
 * every one at its file with what the checker says of each file (38.3), and goes on checking
 * whatever a refusal does not stop (38.33).
 */
export async function compiled(
    appRoot: string,
    kept: AppChecker | undefined,
    checking: boolean,
    build?: Build,
): Promise<{ app: CompiledApp; findings: Diagnosis[] }> {
    const root = realpathSync(appRoot)
    const made = build ?? defaultBuild(root)
    const diagnostics = new Diagnostics(root, checking)
    // ONE LAYOUT for the sources, the rpc files and the public files, and what the tree refuses
    // is met before the checker is asked anything.
    const layout = await (kept?.layout(made) ?? appLayout(root, made))
    diagnostics.adopt([...layout.unparsed, ...layout.refused])
    const app: CompiledApp = {
        files: {},
        tables: {},
        rpcFiles: {},
        modules: {},
        workers: layout.workers,
        classes: [],
        build: made,
        routes: [],
        mounts: [],
        sources: layout.own,
        warnings: diagnostics.warnings,
        published: layout.published,
        launcherPaints:
            isNativeBuild(made) &&
            layout.sources.some(
                (source) =>
                    source.relative === launcherFile(made) && source.paints,
            ),
        filesUpdate:
            layout.sources.some((source) =>
                source.hooks.includes('allowUpdate'),
            ) ||
            layout.rpcFiles.some((file) => file.hooks.includes('allowUpdate')),
    }
    // 16.2 — an app of rpc files alone is still an app; one of neither has nothing to build, and
    // a check still has its `.ts` to check.
    if (
        !checking &&
        layout.sources.length === 0 &&
        layout.rpcFiles.length === 0
    )
        return { app, findings: [] }

    // One session for the whole compile: opening it spawns the checker, and the cost is paid once
    // rather than per file. `kept` is the caller's to close; one opened here is closed however the
    // compile ends.
    const checker = kept ?? (await openChecker(root))
    try {
        const emitted = await compiledSources(
            layout,
            checker,
            layout.sources,
            [],
            diagnostics,
            checking,
            true,
        )
        if (emitted !== undefined) Object.assign(app, emitted)
        return { app, findings: diagnostics.findings }
    } finally {
        if (kept === undefined) await checker.close()
    }
}

/**
 * What the compile makes of `own`, everything it finds in it kept in `diagnostics` — THE ONE STEP
 * `abide check` runs over the app and an editor over the one file it holds (38.11), so the squiggle
 * and the line CI fails on are one finding: the projection, the reads, the checker's diagnoses
 * (`checking`), the lints and the emit.
 *
 * `beside` is lowered quietly with `own`, for the types it lends (33.4) and reported on by nobody;
 * `scripts` is whether the app's `.ts` files are checked and read for handlers too, which an editor
 * asking about one page does not want. `undefined` where the emit threw, which `diagnostics` holds
 * at the root.
 */
export async function compiledSources(
    layout: AppLayout,
    checker: AppChecker,
    own: readonly PlacedSource[],
    beside: readonly ParsedSource[],
    diagnostics: Diagnostics,
    checking: boolean,
    scripts: boolean,
): Promise<Awaited<ReturnType<typeof emitApp>> | undefined> {
    const { session } = checker
    // 38.33 — A FILE WHOSE PROJECTION IS REFUSED (34.3, 34.17) is refused at its file, found here
    // because every later step projects it and would refuse it for the whole app.
    const projected: PlacedSource[] = []
    for (const source of own)
        try {
            projectShadow(source.file)
            projected.push(source)
        } catch (thrown) {
            diagnostics.at(source.path, thrown)
        }
    const read = await readSources(
        session,
        [...projected, ...beside],
        diagnostics,
    )
    const placed: ReadSource<PlacedSource>[] = []
    for (const source of read)
        if (!source.quiet) placed.push(source as ReadSource<PlacedSource>)
    if (checking) {
        // THE APP'S OWN FILES ARE REPORTED ON: a dependency's is compiled with them (34.23), and
        // what is wrong inside a package is the package's to report. 34.25 — it is still LOWERED,
        // quietly, or its checked module is never written and an importer reads its props as `any`.
        const diagnosing: typeof read = []
        for (const source of read)
            diagnosing.push(
                (source as Partial<PlacedSource>).dependency
                    ? { ...source, quiet: true }
                    : source,
            )
        const diagnosed = await session.diagnose(
            diagnosing,
            { ...layout, ...(await linkableIn(checker)) },
            scripts,
        )
        diagnostics.check(diagnosed.diagnoses)
        // 27.13 — written only where it changed, so an editor watching the file hears a change.
        if (diagnosed.config !== undefined) {
            const kept = Bun.file(diagnosed.config.path)
            if (
                !(await kept.exists()) ||
                (await kept.text()) !== diagnosed.config.text
            )
                await Bun.write(kept, diagnosed.config.text)
        }
    }
    const { ambient, warned } = await session.lints(
        layout.root,
        projected,
        scripts,
    )
    // 11.37 — a build error, every read named. 11.30, 38.214 — warned on, and the build goes on.
    diagnostics.adopt(ambient)
    diagnostics.warn(warned)
    // What the emit throws with no one file to name is refused at the root; a refusal of a file
    // is refused at it.
    try {
        return await emitApp(
            scripts
                ? layout
                : { ...layout, rpcFiles: [], elsewhere: [], modules: [] },
            session,
            placed,
            diagnostics,
        )
    } catch (thrown) {
        diagnostics.at(layout.root, thrown)
        return undefined
    }
}

/** The emit half of `compiled`, over sources already laid out and read. */
async function emitApp(
    layout: Pick<
        AppLayout,
        | 'root'
        | 'build'
        | 'rpcFiles'
        | 'elsewhere'
        | 'modules'
        | 'routes'
        | 'errors'
        | 'published'
        | 'resolve'
    >,
    session: TypeSession,
    sources: readonly ReadSource<PlacedSource>[],
    refusals: Diagnostics,
): Promise<
    Pick<
        CompiledApp,
        | 'files'
        | 'tables'
        | 'rpcFiles'
        | 'modules'
        | 'routes'
        | 'mounts'
        | 'classes'
    >
> {
    const { root, routes, errors } = layout
    const files: Record<string, CompiledFile> = {}
    const tables: Record<string, string> = {}
    // 16.2 AND 16.28 — THE HANDLERS, read before a module is emitted: the server mounts each one,
    // and the browser holds its wrapper in its place — an rpc file's as that file, a private
    // handler's in the server block's place in its own file's module. Written whether or not there
    // is a page: a handler is answered over http to a caller that has none.
    const mounts = await handlersUnder(
        session,
        sources,
        layout.rpcFiles,
        refusals,
    )
    // 23.39 — EACH RPC FILE OF THE WEB BUILD this build imports, read for its face as this build's
    // own are, and answered here by a stand-in reaching the web build: mounted, so a page's call to
    // its own origin is relayed, and listed nowhere, since the web build lists it.
    const elsewhere = new Set<string>()
    for (const file of layout.elsewhere) elsewhere.add(file.relative)
    const relayed = await handlersUnder(session, [], layout.elsewhere, refusals)
    for (const mount of relayed) {
        mount.cli = false
        mount.mcp = false
        mount.middleware = []
    }
    refuseSharedRoutes(routes, [...mounts, ...relayed], refusals)
    refuseAddressCollision(
        routes,
        [...mounts, ...relayed],
        layout.published,
        refusals,
    )
    mounts.push(...relayed)
    const standIns = standInsOf(mounts)
    const derived = derivedOf(mounts)
    // 37.1 — every module a server block or an rpc file runs in, for the boot to import before
    // `onStart`.
    const servers: string[] = []
    // 38.57, 38.109 — and those of them that file `onConfig`, for a script and a test, which boot
    // nothing, to read the defaults the app runs with.
    const configured: string[] = []
    for (const file of layout.rpcFiles) {
        servers.push(file.relative)
        if (file.hooks.includes('onConfig')) configured.push(file.relative)
    }
    // 39.8 — each file whose own `<style>` names a view transition, by path.
    const transitioning = new Set<string>()
    for (const entry of sources) {
        let emitted: ReturnType<typeof emitSource>
        try {
            emitted = emitSource(
                entry,
                standIns.get(entry.relative),
                entry.text,
                derived.get(entry.relative),
            )
        } catch (thrown) {
            refusals.at(entry.path, thrown)
            continue
        }
        if (entry.file.servers.length > 0) {
            servers.push(entry.relative)
            if (entry.hooks.includes('onConfig'))
                configured.push(entry.relative)
        }
        if (emitted.transitions) transitioning.add(entry.path)
        // 34.26 — a dependency's module runs on the app's runtime, whatever the package carries.
        const onAppRuntime = entry.dependency
            ? (text: string) => onAbideOf(root, entry.path, text)
            : (text: string) => text
        files[entry.relative] = {
            server: onAppRuntime(emitted.server),
            client: onAppRuntime(emitted.client),
            sheet: emitted.sheet,
            // A map placing nothing — a file of markup alone — is left out.
            serverMappings: placing(emitted.serverMappings),
            clientMappings: placing(emitted.clientMappings),
        }
    }
    // THE ROUTE TABLE, as the build's own knowledge rather than a list an app maintains. Which
    // addresses exist is a fact about the file tree (a page is an address, 23.3),
    // so a route that is not a file cannot be written and a file that is one cannot be
    // forgotten. The loaders are dynamic imports, which is what keeps a destination's
    // markup and bindings off the entry page's bundle until somebody navigates there.
    //
    // TWO TABLES OFF ONE LAYOUT, each importing a file's `?component` face — the same addresses
    // either way, which is what keeps the pair from being two walks that can disagree. The
    // server's is written with no page too — an app of handlers alone still answers — and the
    // client's, with the entry that boots it, only where there is a page to boot.
    tables[SERVER_TABLE] = serverTable(
        routes,
        errors,
        servers,
        configured,
        mounts,
        elsewhere,
    )
    // 16.74 — what the browser holds of each rpc file, and the route its hooks are filed at:
    // read by the module's load, which runs before the server table is imported.
    const rpcFiles: Compilation['rpcFiles'] = {}
    for (const mount of mounts)
        // One per file, off the row of the verb its call sends: the one the build read its args off.
        if (!mount.private && mount.method === mount.methods[0])
            rpcFiles[mount.source] = {
                scope: mount.scope,
                platform: platformOf(mount.source),
                client: standIns.get(mount.source) ?? '',
                address: mount.address,
                args: mount.args,
                takesRecord: mount.takesRecord,
                elsewhere: elsewhere.has(mount.source)
                    ? {
                          verbs: mount.methods,
                          stream: mount.copy?.stream === true,
                          faces:
                              mount.copy?.faces ?? SOURCE_MEMBERS.value.members,
                      }
                    : undefined,
            }
    if (routes.length > 0) {
        tables[ROUTES_TABLE] = clientTable(
            routes,
            routesTransitioning(routes, sources, transitioning, layout.resolve),
        )
        // The entry's SOURCE carries the name the bundle is written under — `entry-<hash>.js`
        // from a build and `entry.js` in dev — and its key in the manifest (38.22, 38.5).
        tables[`${CLIENT_ENTRY}.ts`] = entryModule(layout.build)
    }
    return {
        files,
        tables,
        rpcFiles,
        modules: await modulesWithFences(
            session.host,
            layout.modules,
            layout.rpcFiles,
            sources,
            refusals,
        ),
        routes,
        mounts,
        classes: classDirectiveNames(sources),
    }
}

/**
 * `text`, a module compiled from the dependency's `.abide` at `path`, with each of abide's own
 * specifiers written as the path to the file the app's root resolves it to.
 *
 * 34.26 — RELATIVE, so the compilation still serves once the app and its `node_modules` are moved
 * together, and THE FILE the app's own code loads, so the two are one module instance. A path and
 * not a specifier a plugin answers: bun's runtime hands a plugin no bare specifier that names no
 * file, so a mark on `@abide/abide/server` was never read.
 */
function onAbideOf(root: string, path: string, text: string): string {
    const from = dirname(realpathSync(path))
    return respecified(text, (specifier) => {
        if (!isAbideSpecifier(specifier)) return undefined
        let target: string
        try {
            target = resolvedFile(specifier, root)
        } catch {
            return undefined
        }
        const relativePath = posix.relative(from, target)
        return relativePath.startsWith('.') ? relativePath : `./${relativePath}`
    })
}

// `mappings` that place something, or `undefined` for a module of markup alone.
function placing(mappings: string | undefined): string | undefined {
    return mappings !== undefined && /[^;]/.test(mappings)
        ? mappings
        : undefined
}

/**
 * How a table imports the `.abide` at `source`: from `__abide`, one directory below the root, as
 * the module the file compiles to.
 */
function tableImport(source: string): string {
    return JSON.stringify(
        source.endsWith('.abide')
            ? `../../${source}${COMPONENT_QUERY}`
            : `../../${source}`,
    )
}

/**
 * Refuses, naming both, where two files answer one method at one route — at the second.
 *
 * 19.1 — a page answers `GET` at its own, and a handler its method at its address.
 */
function refuseSharedRoutes(
    routes: AppRoute[],
    mounts: Mount[],
    refusals: Diagnostics,
): void {
    const owners = new Map<string, string>()
    const claim = (method: string, route: string, source: string): void => {
        const key = `${method} ${shapeOf(route)}`
        const owner = owners.get(key)
        if (owner === undefined) owners.set(key, source)
        else
            refusals.at(
                source,
                new Error(
                    `abide: ${owner} and ${source} both answer ${method} at ${route}. RULEBOOK 19.1.`,
                ),
            )
    }
    for (const route of routes) claim('GET', route.pattern, route.source)
    for (const mount of mounts) claim(mount.method, mount.address, mount.source)
}

/**
 * Refuses, naming both, where a public file claims a route's address or another public file's — at
 * the public file.
 *
 * 36.12 — the walks that find routes and public files cannot see each other's collisions from
 * inside either one; this is where they meet, and naming BOTH is the clause. Two `public`
 * directories can claim one address too, since each mounts at the path above it (36.10). IN THE
 * COMPILE, so the build, dev and check all ask it (38.33), and a served build trusts the build:
 * `answerRequest` answers a public file AHEAD of any route on the ground that a collision cannot
 * exist at run time, and 30.8 says dev resolves an address the way the built app does.
 */
function refuseAddressCollision(
    routes: AppRoute[],
    mounts: Mount[],
    published: Map<string, string>,
    refusals: Diagnostics,
): void {
    const patterns = new Set<string>()
    for (const route of routes) patterns.add(route.pattern)
    for (const mount of mounts) patterns.add(mount.address)
    const claimed = new Map<string, string>()
    for (const [source, address] of published) {
        const other = claimed.get(address)
        if (patterns.has(address))
            refusals.at(
                source,
                new Error(
                    `abide: ${source} and the route ${address} claim the same address. RULEBOOK 36.12.`,
                ),
            )
        else if (other !== undefined)
            refusals.at(
                source,
                new Error(
                    `abide: ${other} and ${source} are both answered at ${address}. RULEBOOK 36.12.`,
                ),
            )
        else claimed.set(address, source)
    }
}

/** The rows of either route table, one per route, `column` appending the fields only one carries. */
function tableOf(
    routes: AppRoute[],
    column: (route: AppRoute) => string = () => '',
): string {
    const rows: string[] = []
    for (const route of routes) {
        // 35.1 — THE CHAIN IS PART OF THE ADDRESS, so it is in the table rather than resolved at
        // run time: which layouts wrap a page is a fact about the file tree, and the server and
        // the client read it off the same walk for the reason the addresses are (30.8).
        const wrapping = route.layouts.map(
            (layout) => `() => import(${tableImport(layout)})`,
        )
        rows.push(
            `    { pattern: ${JSON.stringify(route.pattern)}, load: () => import(${tableImport(route.source)}), layouts: [${wrapping.join(', ')}], matchers: ${JSON.stringify(route.matchers)}${column(route)} },`,
        )
    }
    return rows.join('\n')
}

/**
 * The source of `routes.ts`, the client's route table and the `start` that boots its router.
 *
 * `host: Element` IS NOT DECORATION. This is a `.ts` file an app bundles, so an app whose own
 * tsconfig includes its build output typechecks it — and a bare `host` is an implicit `any` that
 * fails `tsc` under the `strict` every abide app is written against.
 */
function clientTable(routes: AppRoute[], transitioning: Set<AppRoute>): string {
    return `// Written by \`abide build\`. The addresses this app answers, and what to load for each.
import { listenForRoutes, registerWorker, startRouter } from '${ROUTING_SPECIFIER}'

export const routes = [
${tableOf(routes, (route) => `, transitions: ${transitioning.has(route)}`)}
]

// The router this document gets, the page it arrived on, and the two places a reader navigates
// from (RULEBOOK 30.7). Hydrating here rather than leaving it to the app is what makes the page the server
// painted live without anybody wiring it.
export function start(host: Element) {
    const router = startRouter(routes, host)
    listenForRoutes(router)
    const ready = router.hydrate()
    registerWorker()
    return { router, ready }
}
`
}

/**
 * 39.8 — the routes whose page or layouts reach a `<style>` naming a view transition, their own or
 * one in an `.abide` they import, however deep.
 *
 * A ROOT LAYOUT IS EVERY ROUTE'S, so a rule there turns transitions on for the whole app, and one
 * anywhere else turns them on only for the pages that carry it.
 */
function routesTransitioning(
    routes: AppRoute[],
    sources: readonly ReadSource<PlacedSource>[],
    transitioning: Set<string>,
    resolve: Resolve,
): Set<AppRoute> {
    const chosen = new Set<AppRoute>()
    if (transitioning.size === 0) return chosen
    const byPath = new Map<string, PlacedSource>()
    const pathOf = new Map<string, string>()
    for (const source of sources) {
        byPath.set(source.path, source)
        pathOf.set(source.relative, source.path)
    }
    // Memoized per file across routes: a layout is walked once however many pages it wraps.
    const reaches = new Map<string, boolean>()
    const reach = (path: string): boolean => {
        const known = reaches.get(path)
        if (known !== undefined) return known
        // Settled false before the walk, so an import cycle ends rather than recursing.
        reaches.set(path, false)
        let found = transitioning.has(path)
        const source = byPath.get(path)
        if (!found && source !== undefined)
            for (const target of abideImportsOf(
                path,
                source.file,
                resolve,
            ).values())
                if (reach(target)) {
                    found = true
                    break
                }
        reaches.set(path, found)
        return found
    }
    for (const route of routes)
        for (const relative of [route.source, ...route.layouts]) {
            const path = pathOf.get(relative)
            if (path !== undefined && reach(path)) {
                chosen.add(route)
                break
            }
        }
    return chosen
}

/**
 * The source of `server.ts`: the same addresses, loading the module that PAINTS each page, the
 * error pages, the modules a server block runs in, and every handler.
 *
 * No `start` here and nothing imported: the server holds the matching and the ranking already,
 * and a server table that carried either would be a second copy of both.
 */
function serverTable(
    routes: AppRoute[],
    errors: AppRoute[],
    servers: string[],
    configured: string[],
    mounts: Mount[],
    elsewhere: ReadonlySet<string>,
): string {
    let loaders = ''
    for (const source of servers)
        loaders += `    () => import(${tableImport(source)}),\n`
    let configuring = ''
    for (const source of configured)
        configuring += `    () => import(${tableImport(source)}),\n`
    let handlers = ''
    for (const mount of mounts) {
        const fields = JSON.stringify(mount)
        // The module the handler is declared in — the rpc file, or the `.abide`'s server
        // module, the route table's own — or 23.39 the stand-in for the web build's.
        const load = elsewhere.has(mount.source)
            ? JSON.stringify(`../../${mount.source}${ELSEWHERE_SUFFIX}`)
            : tableImport(mount.source)
        handlers += `    { load: () => import(${load}), ${fields.slice(1, -1)} },\n`
    }
    return `// Written by \`abide build\`. The addresses this app answers, and what paints each.
export const routes = [
${tableOf(routes, clientModules)}
]

// 35.2 — the error pages, by the directory each answers for.
export const errors = [
${tableOf(errors)}
]

// 37.1 — every module a \`<script server>\` runs in, imported before the app boots.
export const servers = [
${loaders}]

// 38.57, 38.109 — those of them that file \`onConfig\`, imported where nothing boots the app.
export const configured = [
${configuring}]

// 16.2 — every handler this app answers over http, and where each is.
export const handlers = [
${handlers}]
`
}

/**
 * The server row's `clientModules` column: what the browser will load at this address.
 *
 * 38.28 — named on the SERVER's row: the server writes the document, and the preloads for the page
 * and its chain have to be in it before the client has run at all. Keys into the manifest
 * `manifestOf` reads off the bundle.
 */
function clientModules(route: AppRoute): string {
    return `, clientModules: ${JSON.stringify([route.source, ...route.layouts])}`
}

/**
 * The wrappers the browser holds in each handler's place, by source.
 *
 * 16.28 — WHAT A BROWSER HOLDS WHERE THE APP WROTE A PRIVATE HANDLER: the same name, the same call
 * over the wire, bound in its `.abide`'s server block's place. 16.74 — an rpc file's is its own
 * module, its default, answered in the file's place.
 */
function standInsOf(mounts: Mount[]): Map<string, string> {
    const lines = new Map<string, string[]>()
    for (const mount of mounts) {
        // 16.111 — one wrapper per `rpc`, written off the row of the verb its call sends.
        if (mount.method !== mount.methods[0]) continue
        const held = lines.get(mount.source) ?? []
        held.push(
            wireLine(
                mount,
                mount.private ? `const ${mount.name} =` : 'export default',
            ),
        )
        lines.set(mount.source, held)
    }
    const standIns = new Map<string, string>()
    for (const [source, held] of lines) standIns.set(source, wireModule(held))
    return standIns
}

/**
 * 19.9, 11.86 — what each private handler's annotation derives, by its binding, by source: what its
 * server module holds it to (15.8). An rpc file's is its face's (`RpcFileFace`).
 */
function derivedOf(mounts: Mount[]): Map<string, DerivedHandlers> {
    const derived = new Map<string, Record<string, DerivedHandlers[string]>>()
    for (const mount of mounts) {
        if (
            !mount.private ||
            (mount.args === undefined && !mount.takesRecord) ||
            mount.method !== mount.methods[0]
        )
            continue
        const held = derived.get(mount.source) ?? {}
        held[mount.name] = mount
        derived.set(mount.source, held)
    }
    return derived
}

/**
 * One handler's wrapper, bound as `binding` writes it.
 *
 * The address is written RELATIVE to the bundle's own directory and resolved against the chunk at
 * run time (16.10), so an app mounted under a sub-path calls its own handlers rather than the
 * root's.
 */
function wireLine(mount: Mount, binding: string): string {
    const at = JSON.stringify(posix.relative(CLIENT_ADDRESS, mount.address))
    // 18.4 — what the handler's value declares that the browser's copy behaves by.
    // 11.29 — and the defaults its parameter writes, which the copy keys by.
    // 19.28 — and a mutation's args document, which a `form` checks a submit against before sending.
    const trailing = [
        mount.copy,
        mount.defaults,
        mount.method === 'GET' ? undefined : mount.args,
    ]
    while (trailing.length > 0 && trailing.at(-1) === undefined) trailing.pop()
    let copy = ''
    for (const each of trailing)
        copy += `, ${each === undefined ? 'undefined' : JSON.stringify(each)}`
    // 16.111 — the one verb its call sends, or every verb it answers where it answers more.
    const verbs = mount.methods.length === 1 ? mount.method : mount.methods
    return `${binding} __wire(${JSON.stringify(verbs)}, new URL(${at}, import.meta.url).pathname${copy})\n`
}

/** A module of wrappers: the import they share, then each line. */
function wireModule(lines: string[]): string {
    return `// 16.28 — what a browser holds in place of a handler.
import { wire as __wire } from '${WIRE_SPECIFIER}'
${lines.join('')}`
}

// THE ENTRY. An app does not write it: which module boots the client is the build's knowledge,
// exactly as the route table is, and a hand-written entry is one more file to keep in step with a
// layout that moves.
function entryModule(build: Build): string {
    return `// Written by \`abide build\`. What boots this app in a browser.
import { start } from '../../${VIRTUAL_DIRECTORY}/${build}/${ROUTES_TABLE}'

start(document.body)
`
}

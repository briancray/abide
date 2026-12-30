// 34.14, 34.16, 32.17 — EVERY `.abide` IS SERVED AT ITS OWN PATH, compiled, by one plugin the runtime
// and the bundler share. Served there, a compiled module's relative, `#` and bare specifiers resolve
// from the file that wrote them through bun's own resolver — from the app, from a dependency under
// `node_modules`, or from a linked package outside the root alike — so nothing about a file's
// compile depends on where the build would have put it.
//
// WHICH FACE AN IMPORT GETS IS SPELLED ON ITS SPECIFIER (`MODULE_QUERIES`), because bun hands a plugin
// no import attributes: a compiled module asks for `?component`, a browser module for its own
// `?style`, a text import for `.abide-text` (`TEXT_SUFFIX`). A `.abide` named bare is a module abide
// did not compile asking — on a server that is the bound face 34.16 states, and in a browser the
// component module itself.
//
// THE TABLES — the route, error and handler tables, and in a browser the router's table and the
// entry — are the build's own modules, served from `__abide/<build>` below the root, where no app
// writes. 42.24 — ONE DIRECTORY PER BUILD, so a process that booted one build imports the other's
// table rather than the module it already holds at the same path.
//
// THE RUNTIME'S REGISTRATION IS THE PROCESS'S: a `.abide` filter is answered by the first plugin
// that registered one, so a second app booted in the same process — a test's — adds its compilation
// to this one rather than registering a plugin nobody asks.

import { basename, dirname, resolve } from 'node:path' // bun exposes no path helpers of its own

import { type Build, BUILDS } from '#shared/BUILDS.ts'
import {
    SERVER_RUNTIME_SPECIFIER,
    WORKER_SPECIFIER,
} from '#shared/SPECIFIERS.ts'
import type { WorkerExport } from '#shared/worker/WorkerMessage.ts'

import type { ServerTable } from './answerRequest.ts'
import { belowRoot } from './belowRoot.ts'
import { BRIDGED_FILE, bridgedModuleOf } from './bridgedFileOf.ts'
import {
    type Asked,
    BOUND_NAMESPACE,
    CLIENT_NAMESPACE,
    componentNamespaceOf,
    type ElsewhereFile,
    type Face,
    faceOf,
    type Lane,
    realFileOf,
    type RpcFileFace,
    STYLE_NAMESPACE,
    TEXT_NAMESPACE,
} from './faceOf.ts'
import { installSourceMaps, type SourceMaps } from './installSourceMaps.ts'
import { MODULE_EXPORT } from './MODULE_EXPORT.ts'
import {
    CLIENT_QUERY,
    COMPONENT_QUERY,
    ELSEWHERE_FACE,
    ELSEWHERE_SUFFIX,
    RPC_FILE_FACE,
    RPC_FILE_SUFFIX,
    SERVER_QUERY,
    STYLE_QUERY,
    TEXT_SUFFIX,
} from './MODULE_QUERIES.ts'
import { MOUNTABLE } from './MOUNTABLE.ts'
import type { MountRow } from './mountHandlers.ts'
import { placement } from './placement.ts'
import { PRIVATE_EXPORT } from './PRIVATE_EXPORT.ts'
import { realOrAsGiven } from './realOrAsGiven.ts'
import { SERVER_TABLE } from './TABLES.ts'
import { TAGGED } from './TAGGED.ts'
import { VIRTUAL_DIRECTORY } from './VIRTUAL_DIRECTORY.ts'

/** One `.abide`, compiled: its server module, its browser module, its stylesheet and their maps. */
export type CompiledFile = {
    server: string
    /** `''` where the file has nothing to hydrate and nothing imports it by name. */
    client: string
    sheet: string | undefined
    /** 38.97 — each module's `mappings` into the `.abide`, or `undefined` where it places nothing. */
    serverMappings: string | undefined
    clientMappings: string | undefined
}

/**
 * What a compile hands the plugin, and what `abide build` keeps and `abide dev` sends its worker.
 *
 * Every path RELATIVE TO THE ROOT, so a build moved to another directory or another machine is
 * served from wherever its root is then.
 */
export type Compilation = {
    /** Every `.abide` compiled, by its path below the root. */
    files: Record<string, CompiledFile>
    /**
     * Every rpc file, by its path below the root: the route its hooks are filed at (37.1), and
     * the module a browser is handed in its place (16.74), `''` where the browser is handed none.
     */
    rpcFiles: Record<string, RpcFileFace>
    /** 52.134 — every module declaring a fence the build read fields for, by its path below the root, as the text served in its place. */
    modules: Record<string, string>
    /** The build's own modules, by name below `__abide`. */
    tables: Record<string, string>
    /** 55.1 — every worker file, by its path below the root, to how each export answers. */
    workers: Record<string, Record<string, WorkerExport>>
    /** 34.36 — every class a `class:name` directive writes, which the client build lists for a stylesheet tool. */
    classes: string[]
    /** 38.274 — the build this compilation is of, which `build()` reads in its server and its browser. */
    build: Build
}

const RELATIVE_OR_SUBPATH = /^(?:\.\.?\/|#)/

/** The plugin serving `compilation`'s files and tables, for one bundle. */
export function abideModules(
    root: string,
    compilation: Compilation,
): Bun.BunPlugin {
    const held = emptyHeld()
    addCompilation(realOrAsGiven(root), compilation, held)
    return {
        name: 'abide-app',
        setup(build) {
            modulesPlugin(held).setup(build)
            if (held.modules.size > 0)
                rewrittenModulesPlugin(
                    [...held.modules.keys()],
                    held.modules,
                ).setup(build)
        },
    }
}

/**
 * A compilation as the plugin keys it, and answers from: a compiled file, an rpc file or a table
 * by absolute path.
 */
type Held = {
    files: Map<string, CompiledFile>
    rpcFiles: Map<string, RpcFileFace>
    /** 52.134 — each module served as other text than its file's. */
    modules: Map<string, string>
    /** 23.39 — the web build's rpc files this build imports, each answered by its stand-in. */
    elsewhere: Map<string, ElsewhereFile>
    tables: Map<string, string>
    /** 38.211 — each page's route, by its path: what `mount` resolves the address against. */
    pages: Map<string, string>
}

/** A `Held` holding nothing: every field made here, so the two that start empty share one shape. */
function emptyHeld(): Held {
    return {
        files: new Map(),
        rpcFiles: new Map(),
        modules: new Map(),
        elsewhere: new Map(),
        tables: new Map(),
        pages: new Map(),
    }
}

const RUNTIME = emptyHeld()
let registered = false
// The rpc files a registered `rpcFilesPlugin` already answers, by path: its filter is fixed,
// but it reads each face from `RUNTIME`, so a later compilation of the same file needs no second one.
const RPC_FILES_SERVED = new Set<string>()
// The modules a registered `rewrittenModulesPlugin` already answers, by path.
const MODULES_SERVED = new Set<string>()
// The worker files a registered `workerFilesPlugin` already answers, by path.
const WORKER_FILES_SERVED = new Set<string>()

/**
 * Serves `compilation` to this process's imports from now on, and places a stack frame in each of
 * its files (38.97).
 */
export function serveCompilation(root: string, compilation: Compilation): void {
    const real = realOrAsGiven(root)
    const rpcFiles = addCompilation(real, compilation, RUNTIME)
    installSourceMaps(serverMapsOf(compilation, real), real)
    const unserved: string[] = []
    for (const path of rpcFiles)
        if (!RPC_FILES_SERVED.has(path)) {
            RPC_FILES_SERVED.add(path)
            unserved.push(path)
        }
    if (unserved.length !== 0)
        Bun.plugin(rpcFilesPlugin(unserved, RUNTIME.rpcFiles))
    const rewritten: string[] = []
    for (const relative in compilation.modules) {
        const path = resolve(real, relative)
        if (MODULES_SERVED.has(path)) continue
        MODULES_SERVED.add(path)
        rewritten.push(path)
    }
    if (rewritten.length !== 0)
        Bun.plugin(rewrittenModulesPlugin(rewritten, RUNTIME.modules))
    const workers = new Map<string, Record<string, WorkerExport>>()
    for (const [path, kinds] of workerFilesOf(root, compilation))
        if (!WORKER_FILES_SERVED.has(path)) {
            WORKER_FILES_SERVED.add(path)
            workers.set(path, kinds)
        }
    if (workers.size !== 0)
        Bun.plugin(workerFilesPlugin(real, workers, HOSTED_WORKER))
    if (registered) return
    registered = true
    Bun.plugin(modulesPlugin(RUNTIME))
}

// 52.134 — A MODULE THE BUILD ADDED A FENCE'S FIELDS TO, answered at its own path with that text. A module
// an earlier compilation named and a later one does not declares no such fence any more, and is its file.
function rewrittenModulesPlugin(
    paths: string[],
    texts: ReadonlyMap<string, string>,
): Bun.BunPlugin {
    return {
        name: 'abide-rewritten-modules',
        setup(build) {
            build.onLoad(
                {
                    filter: new RegExp(
                        `^(?:${paths.map(RegExp.escape).join('|')})$`,
                    ),
                },
                async (args) => ({
                    contents:
                        texts.get(args.path) ??
                        (await Bun.file(args.path).text()),
                    loader: 'ts',
                }),
            )
        },
    }
}

// 16.2 — AN RPC FILE LOADED AT ITS OWN PATH RE-EXPORTS ITS FACE, so every spelling of its import
// is the module the server mounted. The runtime asks `onResolve` only for a specifier with an
// extension, while `onLoad` is asked by the path the file resolved to, however it was spelled. One
// plugin per compilation that brings files no earlier one named, because the filter is fixed at
// registration, and the runtime's `onLoad` cannot fall through, so the filter names the rpc
// files and nothing else. The face it names
// is resolved by `modulesPlugin`, registered once.
// 16.88 — AND GIVES IT ITS ADDRESS, so a test importing the file calls, links and matches it (44.51)
// with no app booted.
// 15.8, 19.9 — AND HOLDS ITS DEFAULT TO THE SCHEMA ITS ANNOTATION DERIVES, once the face has built it:
// this module is what every import of the file is answered with — the server's mount, a test's own
// import, a component's under `mount` — so a call is held to it whoever makes it.
function rpcFilesPlugin(
    paths: string[],
    faces: ReadonlyMap<string, RpcFileFace>,
): Bun.BunPlugin {
    return {
        name: 'abide-rpc-files',
        setup(build) {
            build.onLoad(
                {
                    filter: new RegExp(
                        `^(?:${paths.map(RegExp.escape).join('|')})$`,
                    ),
                },
                (args) => {
                    const face = JSON.stringify(
                        `${args.path}${RPC_FILE_SUFFIX}`,
                    )
                    const lines = [
                        `export { default } from ${face}`,
                        `import __default from ${face}`,
                        ...heldToFace(faces.get(args.path) as RpcFileFace),
                    ]
                    return { contents: `${lines.join('\n')}\n`, loader: 'js' }
                },
            )
        },
    }
}

/** The lines holding a module's `__default` to `face`'s address, its derived schema and its record args. */
function heldToFace(face: RpcFileFace): string[] {
    const lines = [
        `import { addressed as __addressed, derivedArgs as __derivedArgs, recordArgs as __recordArgs } from '${SERVER_RUNTIME_SPECIFIER}'`,
        `__addressed(__default, ${JSON.stringify(face.address)})`,
    ]
    if (face.args !== undefined)
        lines.push(`__derivedArgs(__default, ${JSON.stringify(face.args)})`)
    if (face.takesRecord) lines.push('__recordArgs(__default)')
    return lines
}

/** Whether `specifier` ends in the name of one of `served`'s stand-ins, with `.ts` or without (23.39). */
function namesElsewhere(served: Held, specifier: string): boolean {
    if (served.elsewhere.size === 0) return false
    const named = basename(specifier, '.ts')
    for (const path of served.elsewhere.keys())
        if (basename(path, '.ts') === named) return true
    return false
}

/** 55.1 — `compilation`'s worker files, by absolute path, to their exports. */
export function workerFilesOf(
    root: string,
    compilation: Compilation,
): Map<string, Record<string, WorkerExport>> {
    const real = realOrAsGiven(root)
    const files = new Map<string, Record<string, WorkerExport>>()
    for (const [relative, kinds] of Object.entries(compilation.workers))
        files.set(resolve(real, relative), kinds)
    return files
}

/**
 * What starts a worker file's thread: the source of a function answering a `Worker`, given the
 * file's absolute path.
 */
export type WorkerSpawn = (path: string) => string

const WORKER_HOST = Bun.fileURLToPath(
    new URL('./workerHost.ts', import.meta.url),
)

/** 55.1 — a server started from its sources runs a worker file in `workerHost`, handed the file's path. */
const HOSTED_WORKER: WorkerSpawn = (path) =>
    `() => { const worker = new Worker(${JSON.stringify(WORKER_HOST)}); worker.postMessage(${JSON.stringify(path)}); return worker }`

// 55.1 — A WORKER FILE IMPORTED IS ITS STAND-INS, one per export, each posting its call to a thread
// `spawn` starts for it (55.4). Its filter names the worker files and nothing else, as `rpcFilesPlugin`'s does,
// because the runtime's `onLoad` cannot fall through. 55.10 — and NEVER IN A BUNDLE A THREAD RUNS
// (`workerBundles`), or in a thread a server started: a worker file imported there is the module.
export function workerFilesPlugin(
    root: string,
    files: ReadonlyMap<string, Record<string, WorkerExport>>,
    spawn: WorkerSpawn,
): Bun.BunPlugin {
    return {
        name: 'abide-worker-files',
        setup(build) {
            if (files.size === 0) return
            build.onLoad(
                {
                    filter: new RegExp(
                        `^(?:${[...files.keys()].map(RegExp.escape).join('|')})$`,
                    ),
                },
                (args) => {
                    const exported = files.get(args.path) as Record<
                        string,
                        WorkerExport
                    >
                    const lines = [
                        `import { declareDefaults as __declareDefaults, WorkerModule as __WorkerModule } from '${WORKER_SPECIFIER}'`,
                        `const __worker = new __WorkerModule(${JSON.stringify(belowRoot(root, args.path))}, ${spawn(args.path)})`,
                    ]
                    // 55.14 — A PARAMETER WHERE THE EXPORT DECLARES ONE, AND ITS DEFAULTS, so a
                    // `reactive` reads the stand-in as the body it reads the export as (11.1, 11.2,
                    // 11.29) — and every argument passed, read off `arguments`, so a default is
                    // the export's to apply in the thread.
                    for (const [
                        name,
                        { kind, declares, defaults },
                    ] of Object.entries(exported)) {
                        lines.push(
                            `export function ${name}(${declares ? 'args' : ''}) { return __worker.${kind}(${JSON.stringify(name)}, [...arguments]) }`,
                        )
                        if (defaults !== null)
                            lines.push(
                                `__declareDefaults(${name}, ${JSON.stringify(defaults)})`,
                            )
                    }
                    return { contents: `${lines.join('\n')}\n`, loader: 'js' }
                },
            )
        },
    }
}

/** What the server's table exports: its routes and error pages, server blocks and handlers. */
export type BuiltTable = ServerTable & {
    /** 37.1 — every module a `<script server>` runs in, imported before the app boots. */
    servers: (() => Promise<unknown>)[]
    /** 38.57, 38.109 — those of `servers` that file `onConfig`. */
    configured: (() => Promise<unknown>)[]
    /** 16.2 — every handler, each row with its module's loader. */
    handlers: MountRow[]
}

/**
 * 38.57, 38.109 — every module of the app's that files `onConfig`, imported where nothing boots the
 * app, so a script and a test read the defaults it runs with. The module is imported whole: what
 * else it files is filed too, and `onStart` runs only around a boot, which neither makes.
 */
export function importConfigured(table: BuiltTable): Promise<unknown> {
    return Promise.all(table.configured.map((load) => load()))
}

/** `build`'s server table of the app at `root`, out of the compilations this process serves. */
export function servedTable(root: string, build: Build): Promise<BuiltTable> {
    return import(
        Bun.pathToFileURL(tablePath(root, build, SERVER_TABLE)).href
    ) as Promise<BuiltTable>
}

/** The path `build`'s table `name` is imported at, below `__abide/<build>` under `root`. */
export function tablePath(root: string, build: Build, name: string): string {
    return `${realOrAsGiven(root)}/${VIRTUAL_DIRECTORY}/${build}/${name}`
}

/** Each server module's map, by the `.abide` it is served at, below `root`. */
export function serverMapsOf(
    compilation: Compilation,
    root: string,
): SourceMaps {
    const maps: SourceMaps = {}
    for (const [relative, compiled] of Object.entries(compilation.files))
        if (compiled.serverMappings !== undefined)
            maps[relative] = [resolve(root, relative), compiled.serverMappings]
    return maps
}

/** Adds `compilation` to `held`, and answers its rpc files' absolute paths. */
function addCompilation(
    root: string,
    compilation: Compilation,
    held: Held,
): string[] {
    // RESOLVED, not joined: a dependency's file is keyed above the root (`../node_modules/…`).
    for (const [relative, compiled] of Object.entries(compilation.files)) {
        const path = resolve(root, relative)
        held.files.set(path, compiled)
        const placed = placement(relative)
        if (placed.kind === 'page' && !placed.dependency)
            held.pages.set(path, placed.route as string)
    }
    const rpcFiles: string[] = []
    for (const [relative, face] of Object.entries(compilation.rpcFiles)) {
        const path = resolve(root, relative)
        if (face.elsewhere !== undefined)
            held.elsewhere.set(path, {
                face,
                carriers: [`${root}/web/`, tablePath(root, 'web', '')],
            })
        else {
            held.rpcFiles.set(path, face)
            rpcFiles.push(path)
        }
    }
    // One of an earlier compilation of the same root left out of this one is its file again.
    for (const path of held.modules.keys())
        if (path.startsWith(`${root}/`)) held.modules.delete(path)
    for (const [relative, text] of Object.entries(compilation.modules))
        held.modules.set(resolve(root, relative), text)
    for (const [name, text] of Object.entries(compilation.tables))
        held.tables.set(tablePath(root, compilation.build, name), text)
    return rpcFiles
}

// `Bun.resolveSync` asks EVERY abide plugin's `onResolve` again — this one's, and the runtime's, which
// is registered for the whole process and so answers inside a bundle too. One flag for all of them
// is what lets the inner ask fall through to bun's resolver rather than be answered again from a
// directory read as a file.
let resolving = false

/**
 * Where `specifier` resolves from the directory `from`, as bun's own resolver answers — never as a
 * face this plugin serves.
 *
 * The compiler asks where a `.abide` IS; in a process serving a compilation, the plugin would
 * answer with the face an import of it gets instead.
 */
export function resolvedFile(specifier: string, from: string): string {
    resolving = true
    try {
        return Bun.resolveSync(specifier, from)
    } finally {
        resolving = false
    }
}

function modulesPlugin(served: Held): Bun.BunPlugin {
    return {
        name: 'abide-modules',
        setup(build) {
            // THE LANE IS THE BUILD'S TARGET: a browser bundle gets each file's browser module, and
            // the runtime — which has no config — and a server bundle get its server module.
            const bundling: boolean = 'config' in build
            const lane: Lane = {
                bundling,
                browser: bundling && build.config.target === 'browser',
            }
            const resolved = (specifier: string, importer: string): string =>
                resolvedFile(specifier, dirname(pathOf(importer)))
            // Each hook below only adapts bun's ask to `faceOf`'s: the file the specifier resolved to,
            // its query taken off, and the answer handed back — a refusal thrown.
            const answer = (
                asked: Asked,
                file: string,
                importer: string,
            ): Face | undefined => {
                const face = faceOf(
                    asked,
                    file,
                    pathOf(importer),
                    lane,
                    served.rpcFiles,
                    served.elsewhere,
                )
                if (face instanceof Error) throw face
                return face
            }
            // A filter off the query's own constant, so renaming one cannot silently stop a match.
            const asking = (asked: Asked, query: string, filter: RegExp) =>
                build.onResolve({ filter }, (args) =>
                    resolving
                        ? undefined
                        : answer(
                              asked,
                              resolved(
                                  args.path.slice(
                                      0,
                                      args.path.length - query.length,
                                  ),
                                  args.importer,
                              ),
                              args.importer,
                          ),
                )
            const abideWith = (query: string) =>
                new RegExp(`\\.abide${RegExp.escape(query)}$`)
            asking(
                'text',
                TEXT_SUFFIX,
                new RegExp(`${RegExp.escape(TEXT_SUFFIX)}$`),
            )
            asking('style', STYLE_QUERY, abideWith(STYLE_QUERY))
            asking('component', COMPONENT_QUERY, abideWith(COMPONENT_QUERY))
            asking('client', CLIENT_QUERY, abideWith(CLIENT_QUERY))
            asking('server', SERVER_QUERY, abideWith(SERVER_QUERY))
            asking('abide', '', /\.abide$/)
            build.onResolve(
                {
                    filter: new RegExp(
                        `/${VIRTUAL_DIRECTORY}/(?:${BUILDS.join('|')})/[^/]+\\.ts$`,
                    ),
                },
                (args) => {
                    if (resolving) return undefined
                    const path = resolve(
                        dirname(pathOf(args.importer)),
                        args.path,
                    )
                    return served.tables.get(path) === undefined
                        ? undefined
                        : { path, namespace: 'abide-table' }
                },
            )

            // AN RPC FILE IS FOUND BY WHERE ITS IMPORT RESOLVES, however the import spells it — the
            // app's own, a mounted package's own page importing an rpc file of its (23.19), or the
            // app importing a mounted one by its package's name: relative, `#` and bare alike.
            // THE FILTER IS THE RPC FILES' NAMES: a hook matching every relative import costs the
            // bundle abide's own `sideEffects`, and the barrel's rest — the validator, the csp — moved
            // into the chunk every page loads (38.94); and since only an import ending in one of those
            // names is resolved again, a package's other imports cost nothing, so a package's are not
            // passed over by where they lie. ONLY IN A BUNDLE: the runtime finds an rpc file by the
            // path it loads at (`rpcFilesPlugin`), and asks no `onResolve` of an extensionless
            // specifier at all.
            // Each rpc file's name without `.ts` — what an import of one ends in.
            const stems = new Set<string>()
            if (bundling)
                for (const path of [
                    ...served.rpcFiles.keys(),
                    ...served.elsewhere.keys(),
                ])
                    stems.add(basename(path, '.ts'))
            if (stems.size !== 0)
                build.onResolve(
                    {
                        filter: new RegExp(
                            `(?:^|/)(?:${[...stems].map(RegExp.escape).join('|')})(?:\\.ts)?$`,
                        ),
                    },
                    (args) => {
                        if (resolving) return undefined
                        let file: string
                        try {
                            file = resolved(args.path, args.importer)
                        } catch {
                            return undefined
                        }
                        return answer('rpc', file, args.importer)
                    },
                )

            // A RELATIVE OR `#` SPECIFIER A FACE IMPORTS AT RUN TIME is resolved from the file the
            // face stands for: bun's runtime reads one from an importer in a namespace as no path
            // at all, and a `#` one, asked by `import()`, as a package. A bare one it resolves
            // itself. Registered after every face, so a `.abide` is still answered as one — and
            // NOT IN A BUNDLE, which needs it for no face it serves,
            // and where a hook matching every relative import in a package costs the bundle that
            // package's `sideEffects`: a two-page app grew by 12 KB, the validator one page never
            // calls moved into the chunk both pages load.
            // 23.39 — A STAND-IN THE BUILD'S TABLE NAMES, relative to it, which no file is at.
            build.onResolve({ filter: ELSEWHERE_FACE }, (args) => ({
                path: resolve(dirname(pathOf(args.importer)), args.path),
            }))
            if (!bundling) {
                // A face `rpcFilesPlugin` re-exports, named by its absolute path, which no file
                // is at.
                build.onResolve({ filter: RPC_FILE_FACE }, (args) => ({
                    path: args.path,
                }))
                // 23.39 — AND THE OTHER BUILD'S RPC FILE, from a file of the build relaying it: its
                // stand-in, whoever the importer is — resolved again only where the specifier ends
                // in one of their names, since a later compilation brings them and a filter is
                // fixed when the plugin registers.
                build.onResolve({ filter: RELATIVE_OR_SUBPATH }, (args) => {
                    if (resolving) return undefined
                    const inNamespace = pathOf(args.importer) !== args.importer
                    if (!inNamespace && !namesElsewhere(served, args.path))
                        return undefined
                    let file: string
                    try {
                        file = resolved(args.path, args.importer)
                    } catch (thrown) {
                        if (inNamespace) throw thrown
                        return undefined
                    }
                    const standIn = served.elsewhere.has(file)
                        ? answer('rpc', file, args.importer)
                        : undefined
                    if (standIn?.path.endsWith(ELSEWHERE_SUFFIX)) return standIn
                    return inNamespace ? { path: file } : undefined
                })
            }

            build.onLoad(
                { filter: /\.abide$/, namespace: componentNamespaceOf(lane) },
                (args) => {
                    const compiled = compiledAt(served, args.path)
                    return {
                        contents: lane.browser
                            ? compiled.client
                            : compiled.server,
                        loader: 'ts',
                    }
                },
            )
            // 16.74, 37.1 — AN RPC FILE: the browser's is its wrapper, and the server's is the file
            // as written, between the two calls that file its hooks at its route — on its first
            // line, so every line of the file stays where its frames name it. ITS FACE is its path
            // with a suffix, in bun's own namespace — so what it imports, relative, `#` or bare,
            // resolves from its directory as the file's own imports do. A namespace of abide's own
            // had bun resolve a bare one from the working directory: a second abide, run from `/`.
            build.onLoad({ filter: RPC_FILE_FACE }, async (args) => {
                const path = realFileOf(args.path)
                const face = served.rpcFiles.get(path) as RpcFileFace
                if (lane.browser) return { contents: face.client, loader: 'js' }
                const text = await Bun.file(path).text()
                return {
                    contents: `import { fileRoute as __fileRoute } from '${SERVER_RUNTIME_SPECIFIER}';__fileRoute(${JSON.stringify(face.scope)}${face.platform === undefined ? '' : `,${JSON.stringify(face.platform)}`});${text}\n;__fileRoute(undefined)\n`,
                    loader: 'ts',
                }
            })
            // 23.39 — THE WEB BUILD'S FILE: a stand-in reaching that build, and none of its code —
            // in the runtime held to its address and schema, as `rpcFilesPlugin` holds the file.
            build.onLoad({ filter: ELSEWHERE_FACE }, (args) => {
                const { face } = served.elsewhere.get(
                    realFileOf(args.path),
                ) as ElsewhereFile
                if (lane.browser) return { contents: face.client, loader: 'js' }
                const { verbs, stream, faces } = face.elsewhere as NonNullable<
                    RpcFileFace['elsewhere']
                >
                const lines = [
                    `import { elsewhere as __elsewhere } from '${SERVER_RUNTIME_SPECIFIER}'`,
                    `const __default = __elsewhere(${JSON.stringify(verbs)}, ${JSON.stringify(face.address)}, ${stream}, ${JSON.stringify(faces)})`,
                    'export default __default',
                ]
                if (!bundling) lines.push(...heldToFace(face))
                return { contents: `${lines.join('\n')}\n`, loader: 'js' }
            })
            // 38.245, 38.249, 38.302, 38.307 — A `.swift` OR `.rs` FILE OF THE APP'S PACKAGE is the
            // module the package's last build wrote for it; the browser's bundle never reaches it
            // (`fenceServer`, 38.250, 38.311).
            build.onLoad({ filter: BRIDGED_FILE }, (args) =>
                bridgedModuleOf(args.path),
            )
            build.onLoad(
                { filter: /.*/, namespace: CLIENT_NAMESPACE },
                (args) => {
                    const path = realFileOf(args.path)
                    return {
                        contents: withSharedModule(
                            withPrivateHandlers(
                                compiledAt(served, path).client,
                                path,
                            ),
                            path,
                        ),
                        loader: 'ts',
                    }
                },
            )
            build.onLoad(
                { filter: /.*/, namespace: BOUND_NAMESPACE },
                (args) => {
                    const path = realFileOf(args.path)
                    return {
                        contents: boundModule(path, served.pages.get(path)),
                        loader: 'js',
                    }
                },
            )
            // A stylesheet is the bundle's; outside one there is no document to apply it to.
            build.onLoad(
                { filter: /.*/, namespace: STYLE_NAMESPACE },
                (args) =>
                    bundling
                        ? {
                              contents:
                                  compiledAt(served, realFileOf(args.path))
                                      .sheet ?? '',
                              loader: 'css',
                          }
                        : { contents: '', loader: 'js' },
            )
            build.onLoad(
                { filter: /.*/, namespace: TEXT_NAMESPACE },
                async (args) => ({
                    contents: `export default ${JSON.stringify(await Bun.file(realFileOf(args.path)).text())}\n`,
                    loader: 'js',
                }),
            )
            build.onLoad(
                { filter: /.*/, namespace: 'abide-table' },
                (args) => ({
                    contents: served.tables.get(args.path) ?? '',
                    loader: 'ts',
                }),
            )
        },
    }
}

// 34.33 — A BROWSER MODULE OUTSIDE A BUNDLE BINDS ITS `<script module>` FROM ITS SERVER MODULE, where
// a bundle's declares it: the two are one process there, and a block evaluated in each was two
// copies of every value it holds — a test's import of the file wrote one, and the component `mount`
// hydrated read the other. The block's lines between its marks (`markedModule`) become an import of
// each name it declares, on as many lines, and what the block exported is the server module's.
const SHARED_MODULE = new RegExp(
    `^// ${MODULE_EXPORT}([\\w$,]+)\\n([\\s\\S]*?)\\n// ${MODULE_EXPORT}$`,
    'm',
)

function withSharedModule(client: string, path: string): string {
    return client.replace(SHARED_MODULE, (block, names: string) => {
        const server = JSON.stringify(`${path}${SERVER_QUERY}`)
        let bound = ''
        for (const name of names.split(','))
            bound += `${bound === '' ? '' : ', '}${MODULE_EXPORT}${name} as ${name}`
        return `import { ${bound} } from ${server}; export * from ${server}${'\n'.repeat(block.split('\n').length - 1)}`
    })
}

// 38.121 — A BROWSER MODULE OUTSIDE A BUNDLE HOLDS EACH PRIVATE HANDLER ITSELF, bound from its file's
// server module, where a bundle's holds the wrapper 16.28 states: no server answers the address that
// wrapper would fetch, and an rpc file's import is already the module the server mounts. Each
// wrapper is one line of `wireLine`'s, `const <name> = __wire(…)`, and an import is hoisted, so the
// line is swapped where it stands.
const PRIVATE_WRAPPER = /^const ([\w$]+) = __wire\(.*$/gm

function withPrivateHandlers(client: string, path: string): string {
    const server = JSON.stringify(`${path}${SERVER_QUERY}`)
    return client.replace(
        PRIVATE_WRAPPER,
        (_line, name: string) =>
            `import { ${PRIVATE_EXPORT}${name} as ${name} } from ${server}`,
    )
}

// AN IMPORTER IN ONE OF THIS PLUGIN'S NAMESPACES CARRIES IT in front of its path at run time — with
// a `/` in front of that again, where the bundler hands the path alone.
function pathOf(importer: string): string {
    return importer.replace(/^\/?abide-[a-z]+:/, '')
}

// THE PATH BUN NAMES A FILE BY HAS ITS LINKS RESOLVED, and so has the root a compilation is served
// under (`serveCompilation`).
function compiledAt(served: Held, path: string): CompiledFile {
    const compiled = served.files.get(path)
    if (compiled === undefined)
        throw new Error(
            `abide: ${path} is imported, and no compile of this app reached it.`,
        )
    return compiled
}

// 34.16 — BOUND, NOT RAW. The compiled module is a function of accessors answering its markup (33.4);
// what an app's own module calls is a function of plain props answering a `Component` (35.4), which
// `render` invokes with nothing. 34.33 — what its `<script module>` exports by name is re-exported
// as the module holds it: one evaluation, which the component face shares.
// 38.119 — and it carries what `mount` hydrates it with: the same accessors, and its browser module.
// 38.134 — a prop written as a getter is read through it on every read, as a parent's would be.
// 38.201 — and one handed as a `Reactive` is bound to it, as a tag's `bind:` would be.
// 38.211 — and a page carries its route, which `mount` resolves the document's address against.
function boundModule(path: string, route: string | undefined): string {
    return `import component from ${JSON.stringify(path)}
export * from ${JSON.stringify(path)}
import { passedProp } from '${SERVER_RUNTIME_SPECIFIER}'
const face = (props = {}, record) => {
    if (record !== undefined) return require(${JSON.stringify(`${path}${CLIENT_QUERY}`)}).default(props, record)
    const accessors = {}
    for (const key in props) {
        const live = Object.getOwnPropertyDescriptor(props, key)?.get
        if (live !== undefined) {
            accessors[key] = () => live.call(props)
            continue
        }
        accessors[key] = passedProp(props[key])
    }
    const bound = () => component(accessors)
    bound[Symbol.for(${JSON.stringify(MOUNTABLE.description)})] = {
        accessors,
        client: () => import(${JSON.stringify(`${path}${CLIENT_QUERY}`)}),
        route: ${JSON.stringify(route ?? null)},
    }
    return bound
}
face[Symbol.for(${JSON.stringify(TAGGED.description)})] = component
export default face
`
}

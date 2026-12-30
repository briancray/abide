import { relative as relativeTo } from 'node:path' // bun exposes no path helpers of its own

import type { Compilation } from '#server/abideModules.ts'
import { isDirectory } from '#server/isDirectory.ts'
import {
    isServerFile,
    isWorkerFile,
    type Placement,
    placement,
    platformOf,
    positionOf,
    routeOf,
} from '#server/placement.ts'
import { workerExports } from '#server/workerExports.ts'
import {
    ABIDE_ADDRESS,
    HEALTH_ADDRESS,
    MCP_ADDRESS,
    MENU_BAR_ADDRESS,
    OPENAPI_ADDRESS,
    PRINCIPAL_ADDRESS,
} from '#shared/ADDRESSES.ts'
import { type Build, isNativeBuild, PLATFORMS } from '#shared/BUILDS.ts'
import { launcherFile } from '#shared/NATIVE_FILES.ts'
import {
    coversRoute,
    parseRoutePattern,
    type Segment,
} from '#shared/routePattern.ts'

import { appFiles } from './appFiles.ts'
import { abideImportsIn, abideImportsOf } from './componentGraph.ts'
import { type Diagnosis, Diagnostics } from './Diagnostics.ts'
import type { RpcFile } from './handlersUnder.ts'
import { hookCalls, hooksIn } from './hookCalls.ts'
import {
    matchersOf,
    type MountedTree,
    type RoutedFile,
    segmentShape,
} from './matchersOf.ts'
import { mountsOf } from './mountsOf.ts'
import { type AbideFile, scriptBodies } from './parseAbide.ts'
import {
    type ParsedFiles,
    type ParsedSource,
    parseSources,
} from './readSources.ts'
import { refuseCrossBuildImports } from './refuseCrossBuildImports.ts'
import { type Resolve, resolverIn } from './resolverIn.ts'
import { attributedImports } from './splitImports.ts'

// THE APP, LAID OUT ONCE PER COMPILE OR CHECK: every `.abide` and rpc file it holds — its own, a
// dependency's it imports, a package's it mounts — each with where it sits and what that makes it
// (`placement`), the route table and the layouts around each route, and what the tree refuses. Every
// reader takes its answer from here rather than asking a path again, so the build's routes, the
// checker's `Routes`, `abide routes` and the browser's fence cannot disagree about one file.

/** One `.abide` in the app, parsed and placed. */
export type PlacedSource = ParsedSource &
    Placement & {
        /** 23.3, 35.14 — a template or a head: a page or an error page that does not is its hooks alone. */
        paints: boolean
        /** 32.17 — another file imports it, so it carries its own markup. */
        invoked: boolean
        /** 37.1 — each of abide's hooks its scripts call, in the order written (`hookCalls`). */
        hooks: string[]
    }

/** One rpc file in the app, read and placed. */
export type PlacedRpcFile = RpcFile & {
    /** 23.14 — the address its default answers at. */
    route: string
    /** 37.1 — the route its hooks are filed at. */
    scope: string
    text: string
    hooks: string[]
    /** 23.26 — each matcher its route names, to the anchored source the route tables carry. */
    matchers: Record<string, string>
}

/** 23.39 — an rpc file of the web build, as a stand-in for it is placed: where it answers there. */
type ElsewhereRpcFile = Omit<PlacedRpcFile, 'text'>

/** A page or an error page and the layouts it renders inside. */
export type AppRoute = {
    /** The address, in the bracket spelling `routePattern` parses. */
    pattern: string
    /** The `.abide` this route paints, relative to the app root. */
    source: string
    /**
     * 35.1 — the `layout.abide` files this page renders inside, outermost first.
     *
     * A fact about the file tree, like the address itself, so a layout cannot be forgotten and
     * cannot be declared twice.
     */
    layouts: string[]
    /** 23.26 — each matcher its pattern names, to the anchored source the route tables carry. */
    matchers: Record<string, string>
}

/** The app at a root, laid out (`appLayout`). */
export type AppLayout = {
    /** Real, as bun resolves every import. */
    root: string
    /** 23.34 — the build laid out: its platform directory read, and every other one's left out. */
    build: Build
    /** Every `.abide` — the app's own first, in path order, then each one they reach. */
    sources: PlacedSource[]
    /** How many of `sources` are the app's own, which is what the commands report. */
    own: number
    /** The rpc files, the app's own and each mounted one, at the position each answers by. */
    rpcFiles: PlacedRpcFile[]
    /**
     * 23.39 — each rpc file of the web build a file of this build imports, which this build answers
     * with a stand-in reaching the web build (`elsewhere`) and never compiles.
     */
    elsewhere: ElsewhereRpcFile[]
    /** 23.3 — the painting pages, each with the layouts around it. */
    routes: AppRoute[]
    /** 35.2 — the painting error pages, each with the layouts around it. */
    errors: AppRoute[]
    /** Every public file's source path to its address. 36.10. */
    published: Map<string, string>
    /** 30.26 — every address a link may name: a page's, a public file's, and 21.4's four. */
    addresses: string[]
    /** 55.1 — every worker file of the app's own, by its path below the root, to its exports. */
    workers: Compilation['workers']
    /** Every module of the app's own and of a directory it mounts, read. */
    modules: ModuleText[]
    /** What the tree refuses, each at its file; a build stops naming every one. */
    refused: Diagnosis[]
    /**
     * What the parser refuses of each `.abide` as the disk holds it, each at its file. Apart from
     * `refused` because it is the TEXT's: an editor's check parses the text it holds instead (38.34).
     */
    unparsed: Diagnosis[]
    /** The resolver every import was followed with, whose answers it keeps. */
    resolve: Resolve
}

/**
 * The app at `root` — real — laid out, every refusal collected at its file (`refused`).
 *
 * ONE WALK (`appFiles`), then each `.abide` parsed and followed through its component imports and its
 * mounts (`withDependencies`), then each placed. A missing root is an app with nothing in it.
 * `kept` is what a caller laying the app out again parsed last time.
 */
export async function appLayout(
    root: string,
    build: Build,
    kept?: ParsedFiles,
): Promise<AppLayout> {
    // COLLECTED, whoever asks: a layout is kept across checks (`AppChecker`), and a build adopts
    // what it found (`Diagnostics.adopt`).
    const refusals = new Diagnostics(root, true)
    const { abide, rpcFiles, params, modules, published } = appFiles(
        root,
        refusals,
        build,
    )
    const resolve = resolverIn()
    // 23.38 — EVERY FILE OF THE APP'S OWN, WITH THE TEXTS ITS IMPORTS ARE READ OFF, collected as the
    // walk reads it and refused in one pass below: a mounted package's file (outside the root) is
    // its own package's business.
    const crossings: { importer: string; texts: readonly string[] }[] = []
    const crossing = (importer: string, texts: readonly string[]): void => {
        if (!importer.startsWith('..')) crossings.push({ importer, texts })
    }
    const moduleTexts = await modulesAt(
        root,
        modules.map((path) => `${root}/${path}`),
    )
    const workers = readModules(moduleTexts, refusals, crossing)
    const paramTexts = await textsAt(params.map((path) => `${root}/${path}`))
    for (let at = 0; at < params.length; at += 1)
        crossing(params[at] as string, [
            (paramTexts[at] as { text: string }).text,
        ])
    const unparsed = new Diagnostics(root, true)
    const own = parseSources(
        await textsAt(abide.map((path) => `${root}/${path}`)),
        unparsed,
        kept,
    )
    const found = await withDependencies(
        root,
        own,
        rpcFiles,
        moduleTexts,
        resolve,
        refusals,
        unparsed,
        kept,
    )
    // 55.1 — a mounted directory's worker files are the app's threads too, by their path from the root.
    Object.assign(
        workers,
        readModules(
            found.mounted.filter((module) => isWorkerFile(module.path)),
            refusals,
            crossing,
        ),
    )
    const sources: PlacedSource[] = []
    for (const source of found.sources) {
        const relative = relativeTo(root, source.path)
        const position =
            found.positions.get(source.path) ?? positionOf(relative)
        const placed = placement(relative, position)
        refusePlace(source, placed, resolve, refusals)
        if (!placed.dependency) crossing(relative, scriptBodies(source.file))
        // By where the file stands, not the route placement gives it: the menu bar extra's page is
        // placed in abide's namespace by abide (38.167).
        if (placed.route !== undefined)
            refuseFrameworkRoute(routeOf(position), relative, refusals)
        sources.push(
            placedSource(source, placed, found.invoked.has(source.path)),
        )
    }
    const texts = await textsAt(found.rpcFiles.map((file) => file.path))
    const placedRpcFiles: PlacedRpcFile[] = []
    for (let at = 0; at < found.rpcFiles.length; at += 1) {
        const file = found.rpcFiles[at] as RpcFile
        const { text } = texts[at] as { text: string }
        const route = routeOf(file.position)
        refuseFrameworkRoute(route, file.relative, refusals)
        crossing(file.relative, [text])
        placedRpcFiles.push({
            ...file,
            route,
            scope: placement(file.relative, file.position).scope,
            text,
            hooks: hooksIn([text]),
            matchers: {},
        })
    }
    // 23.39 — each rpc file of the web build a file of this one imports, by its path. An
    // app with no platform directory has no line to cross, so nothing is scanned.
    const reached = new Set<string>()
    const platformed = await Promise.all(
        PLATFORMS.map((platform) => isDirectory(`${root}/${platform}`)),
    )
    if (platformed.includes(true))
        for (const { importer, texts } of crossings)
            refuseCrossBuildImports(
                root,
                importer,
                texts,
                resolve,
                refusals,
                reached,
                build,
            )
    const elsewhere: ElsewhereRpcFile[] = []
    for (const relative of [...reached].sort()) {
        const position = positionOf(relative)
        elsewhere.push({
            path: `${root}/${relative}`,
            relative,
            position,
            route: routeOf(position),
            scope: placement(relative, position).scope,
            matchers: {},
            hooks: [],
        })
    }
    refuseStrayLauncher(build, sources, placedRpcFiles, refusals)
    const { routes, errors } = routesOf(sources, refusals)
    // 23.26 — every routed file's matchers, a layout's among them for 23.27's sake though no table
    // carries a layout's own.
    const routed: RoutedFile[] = []
    const relativeToPath = new Map<string, string>()
    for (const source of sources) {
        if (source.route === undefined) continue
        relativeToPath.set(source.relative, source.path)
        routed.push({
            path: source.path,
            relative: source.relative,
            position: source.position,
            route: source.route,
        })
    }
    for (const file of placedRpcFiles) routed.push(file)
    const matchers = await matchersOf(
        root,
        routed,
        params.map((path) => `${root}/${path}`),
        found.trees,
        refusals,
    )
    for (const file of placedRpcFiles)
        file.matchers = matchers.get(file.path) ?? {}
    for (const route of [...routes, ...errors])
        route.matchers =
            matchers.get(relativeToPath.get(route.source) ?? '') ?? {}
    const addresses = new Set<string>()
    for (const route of routes) addresses.add(route.pattern)
    for (const address of published.values()) addresses.add(address)
    for (const address of FETCHED_ADDRESSES) addresses.add(address)
    return {
        root,
        build,
        sources,
        own: own.length,
        rpcFiles: placedRpcFiles,
        elsewhere,
        routes,
        errors,
        published,
        addresses: [...addresses].sort(),
        workers,
        modules: [...moduleTexts, ...found.mounted],
        refused: refusals.refused,
        unparsed: unparsed.refused,
        resolve,
    }
}

// 30.26, 21.4 — the framework's own addresses an app fetches, which every app answers at.
const FETCHED_ADDRESSES = [
    OPENAPI_ADDRESS,
    MCP_ADDRESS,
    HEALTH_ADDRESS,
    MENU_BAR_ADDRESS,
    PRINCIPAL_ADDRESS,
]

/** A module read: its path, the same below the root, and its text. */
export type ModuleText = { path: string; relative: string; text: string }

/** Each module at `paths`, read. */
async function modulesAt(
    root: string,
    paths: readonly string[],
): Promise<ModuleText[]> {
    const modules: ModuleText[] = []
    for (const { path, text } of await textsAt(paths))
        modules.push({ path, relative: relativeTo(root, path), text })
    return modules
}

/** The file at each of `paths`, read. The reads overlap. */
function textsAt(
    paths: readonly string[],
): Promise<{ path: string; text: string }[]> {
    return Promise.all(
        paths.map(async (path) => ({
            path,
            text: await Bun.file(path).text(),
        })),
    )
}

/**
 * `parsed` and every `.abide` outside them that one of them imports — a dependency's, or a linked
 * package's — parsed, and every one those import in turn; and every `.abide` under a directory one
 * of them mounts, at the position the mount gives it (23.19). With them, the app's own rpc files
 * — `own`, below `root`, as its walk found them (`appFiles`) — and every one a mounted directory
 * holds, each at the position it answers by.
 *
 * 34.23 — COMPILED WITH THE APP, by the app's checker, so a component a package ships as source is
 * one of the app's in every way but its address: it is never routed (`placeOf`) unless mounted.
 */
async function withDependencies(
    root: string,
    parsed: readonly ParsedSource[],
    own: readonly string[],
    /** The app's own modules, whose components a tag may draw by name of the value (32.34). */
    modules: readonly ModuleText[],
    resolve: Resolve,
    refusals: Diagnostics,
    /** Where what the parser refuses of a file reached here goes, where apart from `refusals`. */
    unparsed: Diagnostics,
    kept: ParsedFiles | undefined,
): Promise<{
    sources: ParsedSource[]
    rpcFiles: RpcFile[]
    /** 23.19 — each mounted `.abide`'s position, by its path; one at its own path is not here. */
    positions: Map<string, string>
    /** 23.26 — each mounted directory, where it mounts, and the param files under it. */
    trees: MountedTree[]
    /** 32.17, 32.36 — every source another one or a module imports, off the one reading of imports done here. */
    invoked: Set<string>
    /** Every module under a mounted directory. */
    mounted: ModuleText[]
}> {
    const all = [...parsed]
    const invoked = new Set<string>()
    const rpcFiles: RpcFile[] = []
    for (const relative of own)
        rpcFiles.push({
            path: `${root}/${relative}`,
            relative,
            position: positionOf(relative),
        })
    // The mounted rpc files placed so far; the app's own is never mounted (23.20).
    const placedOnce = new Set<string>()
    const byPath = new Map<string, ParsedSource>()
    for (const source of all) byPath.set(source.path, source)
    const positions = new Map<string, string>()
    // 23.20 — a directory mounts once, and by whom.
    const mountedBy = new Map<string, string>()
    const trees: MountedTree[] = []
    const mounted: ModuleText[] = []
    const add = async (path: string): Promise<void> => {
        let text: string
        try {
            text = await Bun.file(path).text()
        } catch (thrown) {
            // 38.65 — bun keeps a directory's listing for the process's life, so an import of a file
            // deleted since still resolves; like a specifier that does not, it invokes nothing.
            if ((thrown as { code?: unknown }).code === 'ENOENT') return
            throw thrown
        }
        for (const one of parseSources([{ path, text }], unparsed, kept)) {
            byPath.set(one.path, one)
            all.push(one)
        }
    }
    const invoke = async (targets: Map<string, string>): Promise<void> => {
        for (const target of targets.values()) {
            if (!byPath.has(target)) await add(target)
            if (byPath.has(target)) invoked.add(target)
        }
    }
    // A component a module holds is one a tag may choose by its value, so it fills itself as one
    // named by a tag does.
    const invokeFrom = async (held: readonly ModuleText[]): Promise<void> => {
        for (const { path, text } of held)
            await invoke(abideImportsIn(path, [text], resolve))
    }
    await invokeFrom(modules)
    for (let at = 0; at < all.length; at += 1) {
        const source = all[at] as ParsedSource
        const position =
            positions.get(source.path) ??
            positionOf(relativeTo(root, source.path))
        for (const mount of mountsOf(
            root,
            source.path,
            position,
            source.file,
            refusals,
        )) {
            const other = mountedBy.get(mount.directory)
            if (other !== undefined) {
                refusals.at(
                    source.path,
                    new Error(
                        `abide: ${other} and ${position} both mount ${mount.specifier}, and a directory answers at one place. RULEBOOK 23.20.`,
                    ),
                )
                continue
            }
            mountedBy.set(mount.directory, position)
            trees.push(mount)
            const found = await modulesAt(root, mount.modules)
            mounted.push(...found)
            await invokeFrom(found)
            for (const placed of mount.rpcFiles) {
                // Two mounts can overlap, one directory inside the other; a file is placed once.
                if (placedOnce.has(placed.path)) continue
                placedOnce.add(placed.path)
                rpcFiles.push({
                    path: placed.path,
                    relative: relativeTo(root, placed.path),
                    position: placed.position,
                })
            }
            for (const { path, position: placed } of mount.files) {
                // A file a component import reached first takes its mount's position all the same.
                positions.set(path, placed)
                if (!byPath.has(path)) await add(path)
            }
        }
        await invoke(abideImportsOf(source.path, source.file, resolve))
    }
    return { sources: all, rpcFiles, positions, trees, invoked, mounted }
}

/** `source` at `placed`, with what its own text says it paints and calls. */
export function placedSource(
    source: ParsedSource,
    placed: Placement,
    invoked: boolean,
): PlacedSource {
    return {
        ...source,
        ...placed,
        paints: paints(source.file),
        invoked,
        hooks: hooksIn(scriptBodies(source.file)),
    }
}

/** Whether a page or an error page has anything to paint: a template, or a head. 23.3, 35.14. */
function paints(file: AbideFile): boolean {
    return file.template.length > 0 || file.head.length > 0
}

/**
 * Refuses what a source's place forbids it.
 *
 * 34.20 — a server block under a `public` directory, which holds no component that runs. 34.21 — a file imported as text that is not there, found at build rather than when its
 * module first loads. 35.16 — of the files with an address, a layout at `/` alone writes the
 * document, and `routesOf` refuses the inner of two that do.
 */
function refusePlace(
    source: ParsedSource,
    placed: Placement,
    resolve: Resolve,
    refusals: Diagnostics,
): void {
    const { relative, place, kind } = placed
    if (source.file.servers.length > 0 && place === 'public')
        refusals.at(
            relative,
            new Error(
                `abide: ${relative} has a <script server>, and it is under a public directory, where nothing has an address. Move the file out of it, or the code into a server file under a lib directory. RULEBOOK 34.20.`,
            ),
        )
    const from = source.path.slice(0, source.path.lastIndexOf('/'))
    for (const script of scriptBodies(source.file))
        for (const { specifier } of attributedImports(script, 'text'))
            if (resolve(specifier, from) === undefined)
                refusals.at(
                    relative,
                    new Error(
                        `abide: ${relative} imports ${specifier} as text, and there is no such file. RULEBOOK 34.21.`,
                    ),
                )
    if (
        source.file.document !== undefined &&
        kind !== 'component' &&
        !(kind === 'layout' && placed.route === '/')
    )
        refusals.at(
            relative,
            new Error(
                `abide: ${relative} writes <html>, and of the pages, layouts and error pages only the outermost layout.abide at / writes the document. RULEBOOK 35.16.`,
            ),
        )
}

/**
 * 23.17 — refuses a page, a layout, an error page or a handler that answers in abide's own namespace,
 * by the position it is placed at: an app's own file, or one a mounted package places there (23.19).
 */
function refuseFrameworkRoute(
    route: string,
    relative: string,
    refusals: Diagnostics,
): void {
    if (route === ABIDE_ADDRESS || route.startsWith(`${ABIDE_ADDRESS}/`))
        refusals.at(
            relative,
            new Error(
                `abide: ${relative} answers at ${route}, which is under ${ABIDE_ADDRESS}, where abide's own addresses are. RULEBOOK 23.17.`,
            ),
        )
}

/** 37.13 — the refusal of a hook `module` calls, being neither a `.abide` nor an rpc file. */
export function strayHook(module: string, hook: string): Error {
    return new Error(
        `abide: ${module} calls ${hook}, and it is neither a .abide nor an rpc file, so the call has no route. Export what it is handed and call ${hook} in the page, layout or rpc file it serves. RULEBOOK 37.13.`,
    )
}

/**
 * Every worker file among the modules under a `lib` directory, to its exports, refusing each module
 * that calls a hook, each worker file exporting what no thread can run, and each of the app's own
 * importing across a build directory (23.38), naming the module.
 *
 * 37.13 — a hook called in a module that is neither a `.abide` nor an rpc file runs as the module
 * is imported, before any file's route is set, and not at all where nothing imports it. 55.3 — a
 * worker file's every export is an async function or an async generator function.
 */
function readModules(
    modules: readonly ModuleText[],
    refusals: Diagnostics,
    crossing: (importer: string, texts: readonly string[]) => void,
): Compilation['workers'] {
    const workers: Compilation['workers'] = {}
    for (const { relative: module, text } of modules) {
        crossing(module, [text])
        const hook = hookCalls(text)[0]?.hook
        if (hook !== undefined) refusals.at(module, strayHook(module, hook))
        // 16.73 — an `rpc` answers at the path of the rpc file exporting it, so one a server file
        // exports would answer nowhere.
        if (isServerFile(module) && EXPORTED_RPC.test(text))
            refusals.at(
                module,
                new Error(
                    `abide: ${module} exports an \`rpc\`, which answers only from an rpc file. Export the function, and wrap it in \`rpc\` as the default export of a <name>.rpc.ts in the address directory it answers in — or, for one component's own, export the function from its <script server>. RULEBOOK 16.73.`,
                ),
            )
        if (!isWorkerFile(module)) continue
        const exported = workerExports(module, text)
        if (exported instanceof Error) refusals.at(module, exported)
        else workers[module] = exported
    }
    return workers
}

// An `rpc` declared at an export, as an rpc file declares its default.
const EXPORTED_RPC = /^export\s+(?:const\s+\w+\s*=\s*|default\s+)rpc\b/m

/**
 * Refuses, naming the file, where anything but `build`'s `launcher.abide` calls `onLauncher`.
 *
 * 38.107 — the launch loads that file alone, so a call anywhere else is never read.
 */
function refuseStrayLauncher(
    build: Build,
    sources: readonly PlacedSource[],
    rpcFiles: readonly PlacedRpcFile[],
    refusals: Diagnostics,
): void {
    const launcher = isNativeBuild(build) ? launcherFile(build) : undefined
    const stray = (relative: string): void =>
        refusals.at(
            relative,
            new Error(
                `abide: ${relative} calls onLauncher, which is read from a native build's launcher.abide alone — src/macos/launcher.abide, src/linux/launcher.abide or src/windows/launcher.abide. Move the call there. RULEBOOK 38.107.`,
            ),
        )
    for (const source of sources)
        if (source.position !== launcher && source.hooks.includes('onLauncher'))
            stray(source.relative)
    for (const file of rpcFiles)
        if (file.hooks.includes('onLauncher')) stray(file.relative)
}

/**
 * The painting pages and error pages, each with the layouts around it, refusing two layouts or two
 * error pages at one route.
 *
 * 35.1, 35.12 — every `layout.abide` by the route it covers, one to a route in each tree — outside
 * every build directory, and in the one being built — with the build's inside the other (35.25);
 * 35.13 — and one with no template wraps nothing, being the route's hooks alone. 23.3, 35.14 — a page or an `error.abide`
 * with nothing to paint is its route's hooks alone.
 */
function routesOf(
    sources: readonly PlacedSource[],
    refusals: Diagnostics,
): { routes: AppRoute[]; errors: AppRoute[] } {
    const layouts: { source: string; segments: Segment[]; inBuild: boolean }[] =
        []
    const layoutAt = new Map<string, string>()
    const errorAt = new Map<string, string>()
    // 35.16 — the layouts at `/` that write the document, by whether a build directory holds them.
    const documentAt: {
        shared: string | undefined
        inBuild: string | undefined
    } = { shared: undefined, inBuild: undefined }
    for (const source of sources) {
        if (source.kind !== 'layout' && source.kind !== 'error') continue
        const route = source.route as string
        const inBuild = platformOf(source.relative) !== undefined
        const held = source.kind === 'layout' ? layoutAt : errorAt
        const key = `${inBuild ? 'build' : 'shared'} ${shapeOf(route)}`
        const other = held.get(key)
        if (other !== undefined) {
            refusals.at(
                source.relative,
                new Error(
                    `abide: ${other} and ${source.relative} are both the ${source.kind}.abide at ${route}. RULEBOOK 35.12.`,
                ),
            )
            continue
        }
        held.set(key, source.relative)
        if (source.kind === 'layout' && source.file.document !== undefined)
            documentAt[inBuild ? 'inBuild' : 'shared'] = source.relative
        if (source.kind === 'layout' && source.file.template.length > 0)
            layouts.push({
                source: source.relative,
                segments: parseRoutePattern(route),
                inBuild,
            })
    }
    if (documentAt.shared !== undefined && documentAt.inBuild !== undefined)
        refusals.at(
            documentAt.inBuild,
            new Error(
                `abide: ${documentAt.inBuild} writes <html>, and it stands inside ${documentAt.shared}, which writes the document. Only the outermost layout writes it. RULEBOOK 35.16.`,
            ),
        )
    // 35.1 — every `layout.abide` whose route lies ON THE WAY DOWN to the page's wraps it and no
    // other does, so the test is a prefix of the route, kind by kind, and the nesting order is the
    // route's depth: a shorter route is an outer one. 35.25 — at one route, the build's inside.
    layouts.sort(
        (one, two) =>
            one.segments.length - two.segments.length ||
            Number(one.inBuild) - Number(two.inBuild),
    )
    const routes: AppRoute[] = []
    const errors: AppRoute[] = []
    for (const source of sources) {
        if (source.kind !== 'page' && source.kind !== 'error') continue
        if (!source.paints) continue
        const pattern = source.route as string
        const page = parseRoutePattern(pattern)
        const around: string[] = []
        // 38.167 — the menu bar extra's page stands outside every layout.
        if (source.route !== MENU_BAR_ADDRESS)
            for (const layout of layouts)
                if (coversRoute(layout.segments, page))
                    around.push(layout.source)
        ;(source.kind === 'page' ? routes : errors).push({
            pattern,
            source: source.relative,
            layouts: around,
            matchers: {},
        })
    }
    // 35.2, 35.25 — the build's error page ahead of the one at its route outside every build's: `servedApp`
    // sorts nearest first, stably, so at one route this order is the order they are tried in.
    errors.sort(
        (one, two) =>
            Number(platformOf(two.source) !== undefined) -
            Number(platformOf(one.source) !== undefined),
    )
    return { routes, errors }
}

/**
 * A route with its parameters' names erased: what two routes answering one address share.
 *
 * 19.1 — `/media/[id]` and `/media/[slug]` are one route.
 */
export function shapeOf(route: string): string {
    let shape = ''
    for (const segment of parseRoutePattern(route))
        shape += `/${segmentShape(segment)}`
    return shape === '' ? '/' : shape
}

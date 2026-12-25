// WHERE A FILE SITS IN AN APP, AND SO WHAT IT IS — answered once per file, off the path it answers by
// (its POSITION, 23.19), and read by every walk, fence, emit and check rather than re-derived beside
// each. The route GRAMMAR is `routePattern`'s, which the browser's router reads too; this half is the
// build's and the server's alone, so it stays out of the client's closure.

import { type Dirent, readdirSync } from 'node:fs' // bun has no synchronous directory listing of its own

import { MENU_BAR_ADDRESS } from '#shared/ADDRESSES.ts'
import {
    BUILDS,
    isNativeBuild,
    isPlatform,
    type Platform,
} from '#shared/BUILDS.ts'
import { launcherFile, menuBarFile } from '#shared/NATIVE_FILES.ts'

import { BRIDGED_LANGUAGES } from './bridgedFileOf.ts'
import { RESERVED_DIRECTORIES } from './RESERVED_DIRECTORIES.ts'

/** Where a file sits in an app, which is what it is to every reader (`placeOf`). */
export type Place = 'address' | 'public' | 'lib' | 'dependency' | 'skipped'

/** Whether a `.abide` is a page, a layout, an error page or a component. */
type FileKind = 'page' | 'layout' | 'error' | 'component'

/** One file placed in the app: where it is, where it answers by, and what that makes it. */
export type Placement = {
    /** Below the root for the app's own, and above it — `../node_modules/…` — for a dependency's. */
    relative: string
    /** 23.19 — the path it answers by: its own below the root, or the one its mount gives it. */
    position: string
    place: Place
    /** 23.21 — what a `.abide` at `position` is; an rpc file is read as a page would be. */
    kind: FileKind
    /** 23.14 — the route of a page, a layout or an error page, and `undefined` for a component. */
    route: string | undefined
    /** 37.1 — the route its hooks and private handlers are filed at. */
    scope: string
    /**
     * 34.23 — a package's file, by where it LIES rather than where it answers: compiled on the app's
     * runtime (34.26), and reported on by its package rather than the app.
     */
    dependency: boolean
}

/**
 * The file at `relative` placed at `position`.
 *
 * 23.21 — WHERE IT SITS, THEN ITS NAME. Every `.abide` directly in an address directory is a page
 * but a `layout.abide` and an `error.abide`; one under a fence is a component whatever it is called.
 * 23.37 — the native launcher is no page, and the menu bar extra's is one in abide's namespace
 * (38.167). 37.1 — its hooks are filed at an address's own route; under a `lib` directory, at the
 * route of the directory holding it, so a component an admin page renders runs under the admin
 * route's rungs; under a `public` directory, and for a dependency's file, at the root's.
 *
 * `position` is RELATIVE TO THE APP'S ROOT: its directories are its route, so an absolute path would
 * read the machine's directories as the app's. 23.34 — an own file's is its path with its build
 * directory dropped (`positionOf`).
 */
export function placement(
    relative: string,
    position = positionOf(relative),
): Placement {
    const place = placeOf(position)
    let kind: FileKind = 'component'
    let scope = '/'
    if (NATIVE_PAGES.has(position)) {
        const route = NATIVE_PAGES.get(position)
        return {
            relative,
            position,
            place,
            kind: route === undefined ? 'component' : 'page',
            route,
            scope,
            dependency: placeOf(relative) === 'dependency',
        }
    }
    if (place === 'address') {
        const name = position.slice(position.lastIndexOf('/') + 1)
        kind =
            name === 'layout.abide'
                ? 'layout'
                : name === 'error.abide'
                  ? 'error'
                  : 'page'
        scope = routeOf(position)
    } else if (place === 'lib') {
        const parts = position.split('/')
        // The fence `placeOf` named is the first one, and its name is its place.
        scope = `/${parts.slice(0, parts.indexOf(place)).join('/')}`
    }
    return {
        relative,
        position,
        place,
        kind,
        route: kind === 'component' ? undefined : routeOf(position),
        scope,
        dependency: placeOf(relative) === 'dependency',
    }
}

/**
 * Where the file at `path`, relative to the app's root, sits.
 *
 * - `dependency` — 34.24: a package's, outside the root or under `node_modules`, whose directories
 *   are its package's layout and none of the app's;
 * - `skipped` — under a dot directory, which no walk of the app enters;
 * - `public` or `lib` — 23.15: under that fence, the nearest to the root deciding;
 * - `address` — 23.14: everywhere else, its directories the segments of its route.
 *
 * `path` is a POSITION: an own file's build directory is dropped from it first (`positionOf`), so a
 * `native` or `web` directory here is one like any other (23.35).
 *
 * The last part is the file itself, so a path ending in `/` is a directory and every part is read.
 */
export function placeOf(path: string): Place {
    if (path.startsWith('../') || path.startsWith('/')) return 'dependency'
    const parts = path.split('/')
    for (let index = 0; index < parts.length - 1; index += 1) {
        const part = parts[index] as string
        if (skipped(part))
            return part === 'node_modules' ? 'dependency' : 'skipped'
        if (RESERVED_DIRECTORIES.has(part)) return part as Place
    }
    return 'address'
}

/**
 * The platform whose directory the app's own file at `relative` sits in, or `undefined` where it
 * sits in none and is in every build. 23.34.
 */
export function platformOf(relative: string): Platform | undefined {
    const slash = relative.indexOf('/')
    if (slash === -1) return undefined
    const first = relative.slice(0, slash)
    return isPlatform(first) ? first : undefined
}

/**
 * EACH NATIVE APP'S OWN TWO PAGES, AND WHERE EACH ANSWERS (23.37): the launcher at no address — the
 * launcher answers it — and the menu bar extra's in abide's namespace (38.167). Each keeps its
 * platform directory in its position, and neither is a route of the app.
 */
const NATIVE_PAGES: ReadonlyMap<string, string | undefined> = (() => {
    const pages = new Map<string, string | undefined>()
    for (const build of BUILDS)
        if (isNativeBuild(build)) {
            pages.set(launcherFile(build), undefined)
            pages.set(menuBarFile(build), MENU_BAR_ADDRESS)
        }
    return pages
})()

/** Whether `relative` is one of a native app's own two pages. 23.37. */
export function isNativePage(relative: string): boolean {
    return NATIVE_PAGES.has(relative)
}

/**
 * Where the app's own file at `relative` is placed: its path with its platform directory dropped
 * (23.34), save a native app's own two pages, which keep theirs (23.37).
 */
export function positionOf(relative: string): string {
    if (NATIVE_PAGES.has(relative)) return relative
    const platform = platformOf(relative)
    return platform === undefined
        ? relative
        : relative.slice(platform.length + 1)
}

/** 16.29 — whether `path` names a server file, `<name>.server.<extension>`, which only the server loads. */
export function isServerFile(path: string): boolean {
    return SERVER_FILE.test(path)
}

const SERVER_FILE = /[^/]\.server\.[^./]+$/

/** 55.1 — whether `path` names a worker file, `<name>.worker.ts`, whose exports run in a thread of their own. */
export function isWorkerFile(path: string): boolean {
    return path.endsWith('.worker.ts')
}

/**
 * 16.2 — whether `path` names an rpc file, `<name>.rpc.ts`, whose default `rpc` answers at its
 * own path.
 */
export function isRpcFile(path: string): boolean {
    return path.endsWith('.rpc.ts')
}

/** 23.24 — whether `path` names a param file, `<NAME>.param.ts`, declaring the matcher `NAME`. */
export function isParamFile(path: string): boolean {
    return path.endsWith('.param.ts')
}

/** Whether `path` names a test file, which is never an address nor a module the app runs. */
export function isTestFile(path: string): boolean {
    return path.endsWith('.test.ts')
}

/** Whether `path` names a bench file, which `bun run bench` reads and the app never runs. */
export function isBenchFile(path: string): boolean {
    return path.endsWith('.bench.ts')
}

/** Whether `path` names a declaration file, which the checker reads and nothing runs. */
export function isDeclarationFile(path: string): boolean {
    return path.endsWith('.d.ts')
}

/**
 * What a toolchain writes into the app's source when the author runs it there — cargo beside the
 * crate, `swift build` or Xcode beside the Mac build's package — by its path below the root. abide
 * builds both under the build directory, so no build reads these: no walk descends them, no source
 * hash reads them and no save in them recompiles.
 */
export const TOOLCHAIN_OUTPUTS: ReadonlySet<string> = new Set(
    Object.values(BRIDGED_LANGUAGES).flatMap((language) =>
        language.outputs.map((output) => `${language.directory}/${output}`),
    ),
)

/**
 * Whether a walk of the app passes over the entry `name` at `path` below the root: a dot file or
 * directory, `node_modules`, or what a toolchain wrote there (`TOOLCHAIN_OUTPUTS`).
 */
export function skipped(name: string, path = name): boolean {
    return (
        name.startsWith('.') ||
        name === 'node_modules' ||
        TOOLCHAIN_OUTPUTS.has(path)
    )
}

/**
 * Every file below `relative` under `root` (`''` for the root itself), by its path below `root`,
 * past what `skipped` passes over — the one walk of the app's tree every reader of it takes. A
 * directory that is not there holds nothing; any other failure to list one is thrown.
 */
export function* filesBelow(root: string, relative = ''): Generator<string> {
    let entries: Dirent[]
    try {
        entries = readdirSync(relative === '' ? root : `${root}/${relative}`, {
            withFileTypes: true,
        })
    } catch (thrown) {
        const { code } = thrown as NodeJS.ErrnoException
        if (code === 'ENOENT' || code === 'ENOTDIR') return
        throw thrown
    }
    for (const entry of entries) {
        const path = relative === '' ? entry.name : `${relative}/${entry.name}`
        if (skipped(entry.name, path)) continue
        if (entry.isDirectory()) yield* filesBelow(root, path)
        else yield path
    }
}

/**
 * The route a file answers at — its path below the root without its extension.
 *
 * 23.14 — `media/[id].abide` and `media/getGrid.rpc.ts` are `/media/[id]` and `/media/getGrid`; an
 * `index.abide`, a `layout.abide` and an `error.abide` are their directory's.
 */
export function routeOf(path: string): string {
    const parts = path.split('/')
    const file = parts.pop() as string
    // The extension alone: `[...rest].abide` carries dots of its own.
    if (!DIRECTORY_FILES.has(file)) parts.push(file.replace(EXTENSION, ''))
    return `/${parts.filter((part) => part !== '').join('/')}`
}

const EXTENSION = /\.(?:abide|rpc\.ts)$/

/** 23.14, 23.18 — the names whose route is their directory's, and so a route's wherever they stand. */
export const DIRECTORY_FILES = new Set([
    'index.abide',
    'layout.abide',
    'error.abide',
])

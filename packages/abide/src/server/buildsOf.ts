import { type Dirent, readdirSync } from 'node:fs' // bun has no directory listing of its own

import { type Build, BUILDS, type Platform } from '#shared/BUILDS.ts'
import {
    LAUNCHER_PAGE,
    MACOS_DIRECTORY,
    MENU_BAR_PAGE,
} from '#shared/NATIVE_FILES.ts'

import { isRpcFile, placement, skipped } from './placement.ts'

/**
 * Whether the app under `root` has the Mac build: its `macos` directory holds a file. 38.267.
 */
export function hasNative(root: string): boolean {
    return holdsFile(`${root}/${MACOS_DIRECTORY}`)
}

/**
 * Every build the app under `root` has, the web one first: the web one where a file stands outside
 * `macos` or the Mac one is not there, and the Mac one where `macos` holds a file. 38.272,
 * 38.267, 38.278.
 */
export function buildsOf(root: string): Build[] {
    const native = hasNative(root)
    const builds: Build[] = !native || holdsOutsideNative(root) ? ['web'] : []
    if (native) builds.push('macos')
    return builds
}

/**
 * Every platform `abide build` makes for the app under `root`: its builds, and the visionOS app
 * where `visionos` holds a file. 38.272.
 */
export function platformsOf(root: string): Platform[] {
    const platforms: Platform[] = buildsOf(root)
    if (holdsFile(`${root}/visionos`)) platforms.push('visionos')
    return platforms
}

// Whether the app under `root` holds a file outside its `macos` directory.
function holdsOutsideNative(root: string): boolean {
    let entries: Dirent[]
    try {
        entries = readdirSync(root, { withFileTypes: true })
    } catch {
        return false
    }
    for (const entry of entries) {
        if (skipped(entry.name) || entry.name === MACOS_DIRECTORY) continue
        if (!entry.isDirectory()) return true
        if (holdsFile(`${root}/${entry.name}`)) return true
    }
    return false
}

/**
 * Whether the app under `root` is split: it has both builds, and a build directory holds a route —
 * a page or an rpc file — so the two answer differently. The native app's own two pages are no
 * route of the app's (23.37). 38.281.
 */
export function isSplit(root: string): boolean {
    if (buildsOf(root).length < 2) return false
    for (const build of BUILDS) if (holdsRoute(root, build)) return true
    return false
}

// Whether `relative`, a directory below `root`, holds a page or an rpc file anywhere below it.
function holdsRoute(root: string, relative: string): boolean {
    let entries: Dirent[]
    try {
        entries = readdirSync(`${root}/${relative}`, { withFileTypes: true })
    } catch {
        return false
    }
    for (const entry of entries) {
        if (skipped(entry.name)) continue
        const path = `${relative}/${entry.name}`
        if (entry.isDirectory()) {
            if (holdsRoute(root, path)) return true
            continue
        }
        if (path === LAUNCHER_PAGE || path === MENU_BAR_PAGE) continue
        const placed = placement(path)
        if (placed.place !== 'address') continue
        if (isRpcFile(path)) return true
        if (path.endsWith('.abide') && placed.kind === 'page') return true
    }
    return false
}

/**
 * The build a reader that names none means: the native one where the app has it, else the web one.
 * 42.23.
 */
export function defaultBuild(root: string): Build {
    return hasNative(root) ? 'macos' : 'web'
}

// Whether `directory` holds a file anywhere below it, a dot entry's and `node_modules`' aside.
function holdsFile(directory: string): boolean {
    let entries: Dirent[]
    try {
        entries = readdirSync(directory, { withFileTypes: true })
    } catch {
        return false
    }
    for (const entry of entries) {
        if (skipped(entry.name)) continue
        if (!entry.isDirectory()) return true
        if (holdsFile(`${directory}/${entry.name}`)) return true
    }
    return false
}

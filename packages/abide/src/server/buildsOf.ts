import { type Dirent, readdirSync } from 'node:fs' // bun has no directory listing of its own

import {
    type Build,
    BUILDS,
    isBuild,
    type Platform,
    PLATFORM_FACTS,
    PLATFORMS,
} from '#shared/BUILDS.ts'
import { MACOS_DIRECTORY } from '#shared/NATIVE_FILES.ts'

import { isNativePage, isRpcFile, placement, skipped } from './placement.ts'

/**
 * Every build the app under `root` has, the web one first: the web one where a file stands outside
 * `macos` or the Mac one is not there, and the Mac one where `macos` holds a file. 38.270,
 * 38.266, 38.275.
 */
export function buildsOf(root: string): Build[] {
    const macos = holds(root, MACOS_DIRECTORY, anyFile)
    const builds: Build[] =
        !macos || holds(root, '', anyFile, MACOS_DIRECTORY) ? ['web'] : []
    if (macos) builds.push('macos')
    return builds
}

/**
 * Every platform `abide build` makes for the app under `root`: its builds, and the visionOS app
 * where `visionos` holds a file. 38.270.
 */
export function platformsOf(root: string): Platform[] {
    const platforms: Platform[] = buildsOf(root)
    for (const platform of PLATFORMS)
        if (
            !isBuild(platform) &&
            PLATFORM_FACTS[platform].holds !== 'nothing' &&
            holds(root, platform, anyFile)
        )
            platforms.push(platform)
    return platforms
}

/**
 * Whether the app under `root` is split: it has both builds, and a build directory holds a route —
 * a page or an rpc file — so the two answer differently. The Mac app's own two pages are no route
 * of the app's (23.37). 38.278.
 */
export function isSplit(root: string): boolean {
    if (buildsOf(root).length < 2) return false
    for (const build of BUILDS) if (holds(root, build, isRoute)) return true
    return false
}

/**
 * The build a reader that names none means: the Mac one where the app has it, else the web one —
 * and the web one where there is no app. The one fallback every entry reads. 42.23.
 */
export function defaultBuild(root: string | undefined): Build {
    return root !== undefined && holds(root, MACOS_DIRECTORY, anyFile)
        ? 'macos'
        : 'web'
}

const anyFile = (): boolean => true

// A page or an rpc file the app answers at, the Mac app's own two pages aside (23.37).
function isRoute(path: string): boolean {
    if (isNativePage(path)) return false
    const placed = placement(path)
    if (placed.place !== 'address') return false
    return (
        isRpcFile(path) || (path.endsWith('.abide') && placed.kind === 'page')
    )
}

/**
 * Whether `relative`, a directory below `root` (`''` for the root itself), holds a file `match`
 * takes anywhere below it, by its path below `root` — a dot entry's, `node_modules`' and the
 * directory `except` names aside.
 */
function holds(
    root: string,
    relative: string,
    match: (path: string) => boolean,
    except?: string,
): boolean {
    let entries: Dirent[]
    try {
        entries = readdirSync(relative === '' ? root : `${root}/${relative}`, {
            withFileTypes: true,
        })
    } catch {
        return false
    }
    for (const entry of entries) {
        const path = relative === '' ? entry.name : `${relative}/${entry.name}`
        if (skipped(entry.name, path) || entry.name === except) continue
        if (entry.isDirectory() ? holds(root, path, match) : match(path))
            return true
    }
    return false
}

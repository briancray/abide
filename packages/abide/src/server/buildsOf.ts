import {
    type Build,
    BUILDS,
    isBuild,
    type Platform,
    PLATFORM_FACTS,
    PLATFORMS,
} from '#shared/BUILDS.ts'

import {
    filesBelow,
    isNativePage,
    isRpcFile,
    placement,
    platformOf,
} from './placement.ts'

/**
 * Every build the app under `root` has, the web one first: each other build whose directory holds a
 * file, and the web one where a file stands outside those or there is no other. 38.270, 38.266,
 * 38.275.
 */
export function buildsOf(root: string): Build[] {
    const builds: Build[] = []
    for (const build of BUILDS)
        if (build !== 'web' && holds(root, build, anyFile)) builds.push(build)
    if (builds.length === 0 || holds(root, '', isWebs)) builds.unshift('web')
    return builds
}

/**
 * Every platform `abide build` makes for the app under `root`: its builds, and each shell app whose
 * platform directory holds a file. 38.270.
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
 * Whether the app under `root` is split: it has several builds, and a build directory holds a route —
 * a page or an rpc file — so they answer differently. The Mac app's own two pages are no route
 * of the app's (23.37). 38.278.
 */
export function isSplit(root: string): boolean {
    if (buildsOf(root).length < 2) return false
    for (const build of BUILDS) if (holds(root, build, isRoute)) return true
    return false
}

/**
 * The build a reader that names none means: the Mac one where the app has it, else the Linux one,
 * else the web one — and the web one where there is no app. The one fallback every entry reads. 42.23.
 */
export function defaultBuild(root: string | undefined): Build {
    if (root !== undefined)
        for (const build of BUILDS)
            if (build !== 'web' && holds(root, build, anyFile)) return build
    return 'web'
}

const anyFile = (): boolean => true

// A file the web build may carry: one under no other build's directory.
function isWebs(path: string): boolean {
    const platform = platformOf(path)
    return platform === 'web' || !isBuild(platform)
}

// A page or an rpc file the app answers at, the Mac app's own two pages aside (23.37).
function isRoute(path: string): boolean {
    if (isNativePage(path)) return false
    const placed = placement(path)
    if (placed.place !== 'address') return false
    return (
        isRpcFile(path) || (path.endsWith('.abide') && placed.kind === 'page')
    )
}

// Whether `relative`, a directory below `root` (`''` for the root itself), holds a file `match` takes.
function holds(
    root: string,
    relative: string,
    match: (path: string) => boolean,
): boolean {
    for (const path of filesBelow(root, relative)) if (match(path)) return true
    return false
}

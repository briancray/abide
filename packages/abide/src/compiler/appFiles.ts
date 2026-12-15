// 23.14 — WHERE AN APP'S ADDRESSES ARE, read off the tree in one walk. A file directly in a directory
// below the root is an address — a page, a layout, an error page or an rpc file — and nothing
// else is there but its tests and the param files its segments name (23.22, 23.24); a fence is never one (23.15): `public` holds files answered as
// authored at the path of the directories above it, and `lib` holds the rest, a server file among it
// (23.23). So listing a directory lists its routes.
//
// ONE WALK for the sources, the rpc files, the lib modules, and the public files `abide build`
// copies and `abide dev` answers, and the refusals (23.16, 23.18, 23.22, 23.23) — each
// file what `placeOf` says of its path, so the walk and every reader of one path agree, and ONE SKIP
// RULE, `skipped`, for every walk of the tree.
//
// A WALK RATHER THAN A GLOB: a glob descends `node_modules` and the build output before a filter
// can drop them.

import { type Dirent, readdirSync } from 'node:fs' // bun has no directory listing of its own

import { bridgedLanguageOf } from '#server/bridgedFileOf.ts'
import { packageDirectory } from '#server/packageDirectory.ts'
import {
    DIRECTORY_FILES,
    filesBelow,
    isBenchFile,
    isDeclarationFile,
    isParamFile,
    isRpcFile,
    isServerFile,
    isTestFile,
    placeOf,
    positionOf,
    skipped,
} from '#server/placement.ts'
import { RENAMED } from '#server/RENAMED.ts'
import {
    PUBLIC_DIRECTORY,
    RESERVED_DIRECTORIES,
} from '#server/RESERVED_DIRECTORIES.ts'
import {
    type Build,
    isPlatform,
    type Platform,
    PLATFORM_FACTS,
} from '#shared/BUILDS.ts'
import {
    MACOS_BUNDLE_DIRECTORY,
    MACOS_DIRECTORY,
} from '#shared/NATIVE_FILES.ts'

import type { Diagnostics } from './Diagnostics.ts'

/** What one walk of the app finds, every path relative to the root. */
type AppFiles = {
    /** Every `.abide`, in path order. */
    abide: string[]
    /** Every rpc file, in path order. */
    rpcFiles: string[]
    /** 23.24 — every param file directly in an address directory, in path order. */
    params: string[]
    /** Every module under a `lib` directory, in path order — read for 37.13. */
    modules: string[]
    /** Every file under a `public` directory, to the address it is answered at below the mount. */
    published: Map<string, string>
}

/**
 * The app's `.abide` sources, rpc files, lib modules and public files, refusing a tree 23.16,
 * 23.18, 23.22 or 23.23 forbids into `refusals`, each at its path below the root.
 *
 * 23.34 — `build` is the build being made: the root's directory of the other build is passed over,
 * and its own is walked as the files below it would be. `undefined` walks a tree that has no builds —
 * a mounted package's (23.35) — where a `native` or `web` directory is one like any other.
 *
 * A missing root is an app with nothing in it, not a fault.
 */
export function appFiles(
    root: string,
    refusals: Diagnostics,
    build?: Build,
): AppFiles {
    const files: AppFiles = {
        abide: [],
        rpcFiles: [],
        params: [],
        modules: [],
        published: new Map(),
    }
    // 23.22, 38.25 — a root that is its package's directory holds the package's own files beside its
    // pages.
    const packaged = packageDirectory(root) === root
    walk(root, '', undefined, files, refusals, build, packaged)
    files.abide.sort()
    files.rpcFiles.sort()
    files.params.sort()
    files.modules.sort()
    return files
}

// `reserved` is the nearest reserved directory above `relative` — its path and its name — or
// `undefined` where none is: what 23.16 refuses is the nesting of two, which is a directory's shape
// rather than a file's place.
/**
 * Where `path` stands for placing: below its platform's directory where the tree has builds, and as
 * it is where it has none — a mounted package's own `macos/` is a directory like any other.
 */
function placedAt(path: string, build: Build | undefined): string {
    return build === undefined ? path : positionOf(path)
}

function walk(
    directory: string,
    relative: string,
    reserved: { path: string; name: string } | undefined,
    files: AppFiles,
    refusals: Diagnostics,
    build: Build | undefined,
    packaged = false,
): void {
    let entries: Dirent[]
    try {
        entries = readdirSync(directory, { withFileTypes: true })
    } catch (thrown) {
        if ((thrown as { code?: unknown }).code === 'ENOENT') return
        throw thrown
    }
    for (const entry of entries) {
        const path = `${relative}${entry.name}`
        if (skipped(entry.name, path)) continue
        // 38.265 — a name the app's tree held before it was renamed, refused where it stands.
        const renamed =
            build === undefined
                ? undefined
                : renamedAt(directory, relative, entry)
        if (renamed !== undefined) {
            refusals.at(path, new Error(renamed))
            continue
        }
        if (entry.isDirectory() && relative === '' && build !== undefined) {
            // 23.34 — another platform's directory is not this build's at all; one no build serves
            // holds only what 23.41 lets it, read on every build's walk.
            if (entry.name !== build && isPlatform(entry.name)) {
                refuseUnserved(directory, entry.name, refusals)
                continue
            }
        }
        if (entry.isDirectory()) {
            let within = reserved
            if (RESERVED_DIRECTORIES.has(entry.name)) {
                if (reserved !== undefined)
                    refusals.at(
                        path,
                        new Error(
                            `abide: ${path} is a ${entry.name} directory under the ${reserved.name} directory ${reserved.path}. RULEBOOK 23.16.`,
                        ),
                    )
                within = { path, name: entry.name }
            }
            walk(
                `${directory}/${entry.name}`,
                `${path}/`,
                within,
                files,
                refusals,
                build,
            )
            continue
        }
        const place = placeOf(placedAt(path, build))
        // 23.23 — a server file is code the server alone runs, and stands in a lib directory.
        if (isServerFile(path) && place !== 'lib') {
            refusals.at(
                path,
                new Error(
                    `abide: ${path} is a server file under no lib directory. Move it into a lib directory, beside it or in any directory above it; a module answering at an address is a <name>.rpc.ts. RULEBOOK 23.23.`,
                ),
            )
            continue
        }
        // 23.33 — an rpc file answers at its path, and nothing under a fence has one.
        if (isRpcFile(path) && place !== 'address') {
            refusals.at(
                path,
                new Error(
                    `abide: ${path} is an rpc file under a ${place} directory, where nothing has an address. Move it into the address directory it answers in, or export its function from a <name>.server.ts and wrap it in an \`rpc\` there. RULEBOOK 23.33.`,
                ),
            )
            continue
        }
        const abide = path.endsWith('.abide')
        if (abide) files.abide.push(path)
        if (place === 'address') {
            if (
                isTestFile(path) ||
                isBenchFile(path) ||
                isDeclarationFile(path)
            )
                continue
            if (isParamFile(path)) {
                files.params.push(path)
                continue
            }
            if (!abide && !isRpcFile(path)) {
                if (packaged && relative === '' && !path.endsWith('.ts'))
                    continue
                refusals.at(
                    path,
                    new Error(
                        `abide: ${path} is directly in an address directory, which holds pages, layouts, error pages, rpc files, param files, test files, bench files and declaration files alone. ${path.endsWith('.ts') ? 'Name a module whose `rpc` answers here <name>.rpc.ts, or move anything else' : 'Move it'} into a lib directory, beside it or in any directory above it. RULEBOOK 23.22.`,
                    ),
                )
                continue
            }
            if (!abide) files.rpcFiles.push(path)
            continue
        }
        // Any other place is a fence's, and the walk passed through it.
        const fence = reserved as { path: string; name: string }
        if (DIRECTORY_FILES.has(entry.name))
            refusals.at(
                path,
                new Error(
                    `abide: ${path} is under the ${fence.name} directory ${fence.path}, where nothing has an address, and ${entry.name} is a route's name. RULEBOOK 23.18.`,
                ),
            )
        else if (place === 'public')
            files.published.set(
                path,
                publicAddress(
                    placedAt(path, build),
                    placedAt(fence.path, build),
                ),
            )
        else if (place === 'lib' && isModule(path)) files.modules.push(path)
    }
}

/**
 * 23.41 — a platform directory no build serves holds no route and nothing a server runs: visionOS's
 * holds its app's packaging under `lib`, and Swift there waits for a bridge a page calls it through;
 * `windows` and `linux` hold nothing yet. Refused at each file, by its path below
 * the root.
 */
function refuseUnserved(
    root: string,
    platform: Platform,
    refusals: Diagnostics,
): void {
    const { holds } = PLATFORM_FACTS[platform]
    if (holds === 'everything') return
    for (const path of filesBelow(root, platform)) {
        const file = path.slice(platform.length + 1)
        if (holds === 'lib' && file.startsWith('lib/')) {
            // Any bridged language, not Swift alone: what a server module imports has no server here.
            const language = bridgedLanguageOf(file)
            if (language !== undefined)
                refusals.at(
                    path,
                    new Error(
                        `abide: ${path} is ${language.name} for ${PLATFORM_FACTS[platform].name}, which runs no server to import it, and abide has no bridge a page calls ${language.name} through yet. RULEBOOK 23.41.`,
                    ),
                )
            continue
        }
        refusals.at(
            path,
            new Error(
                holds === 'lib'
                    ? `abide: ${path} is under src/${platform}/ outside its lib: ${PLATFORM_FACTS[platform].name} runs no server and connects to one, so nothing there is served. Move a page or rpc file it shows into src/${PLATFORM_FACTS[platform].servedBy}/ or the shared tree; src/${platform}/lib/ holds its Info.plist and entitlements. RULEBOOK 23.41.`
                    : `abide: ${path} is under src/${platform}/, and abide makes no ${platform} app yet: the directory is reserved for one. RULEBOOK 23.41.`,
            ),
        )
    }
}

/**
 * What the app's tree is told for an entry `RENAMED` names where it stands below `relative` in
 * `directory`, or `undefined` for one it does not: a root directory renamed that still holds a file,
 * or a Mac bundle file directly in the Mac build's directory rather than its `lib`. 38.265.
 */
function renamedAt(
    directory: string,
    relative: string,
    entry: Dirent,
): string | undefined {
    if (relative === '' && entry.isDirectory()) {
        const now = RENAMED.directories[entry.name]
        // An emptied one, as `git mv` leaves it, holds nothing to move.
        if (now === undefined || filesBelow(directory, entry.name).next().done)
            return undefined
        return `abide: ${entry.name}/ is a directory renamed: move what it holds to ${now}. RULEBOOK 23.34, 38.265.`
    }
    if (
        relative === `${MACOS_DIRECTORY}/` &&
        RENAMED.bundleFiles.has(entry.name)
    )
        return `abide: ${relative}${entry.name} is a file of the Mac app's bundle, which stands in ${MACOS_BUNDLE_DIRECTORY}. Move it to ${MACOS_BUNDLE_DIRECTORY}/${entry.name}. RULEBOOK 38.264, 38.265.`
    return undefined
}

/** Whether `path` names a module the app runs — neither a declaration, a test nor a bench. */
function isModule(path: string): boolean {
    return (
        path.endsWith('.ts') &&
        !isDeclarationFile(path) &&
        !isTestFile(path) &&
        !isBenchFile(path)
    )
}

// 36.10 — the directories above `public`, then the file's own path below it.
function publicAddress(path: string, directory: string): string {
    const above = directory.slice(0, -PUBLIC_DIRECTORY.length)
    return `/${above}${path.slice(directory.length + 1)}`
}

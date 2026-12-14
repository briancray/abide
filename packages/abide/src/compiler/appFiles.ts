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

import { packageDirectory } from '#server/packageDirectory.ts'
import {
    DIRECTORY_FILES,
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
import {
    PUBLIC_DIRECTORY,
    RESERVED_DIRECTORIES,
} from '#server/RESERVED_DIRECTORIES.ts'
import { type Build, BUILDS } from '#shared/BUILDS.ts'
import {
    NATIVE_BUNDLE_DIRECTORY,
    NATIVE_DIRECTORY,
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
        if (skipped(entry.name)) continue
        const path = `${relative}${entry.name}`
        // 38.266 — the bundle's files stand in the native build's `lib`.
        if (
            build !== undefined &&
            relative === `${NATIVE_DIRECTORY}/` &&
            MOVED.has(entry.name)
        ) {
            refusals.at(
                path,
                new Error(
                    `abide: ${path} is a file of the native app's bundle, which stands in ${NATIVE_BUNDLE_DIRECTORY}. Move it to ${NATIVE_BUNDLE_DIRECTORY}/${entry.name}. RULEBOOK 38.265, 38.266.`,
                ),
            )
            continue
        }
        if (entry.isDirectory()) {
            // 23.34 — the other build's directory is not this build's at all.
            if (
                relative === '' &&
                build !== undefined &&
                entry.name !== build &&
                (BUILDS as readonly string[]).includes(entry.name)
            )
                continue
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
        const place = placeOf(build === undefined ? path : positionOf(path))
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
                    build === undefined ? path : positionOf(path),
                    build === undefined ? fence.path : positionOf(fence.path),
                ),
            )
        else if (place === 'lib' && isModule(path)) files.modules.push(path)
    }
}

/** 38.265 — what stood directly in `src/native/` before the bundle's files moved to its `lib`. */
const MOVED: ReadonlySet<string> = new Set([
    'Info.plist',
    'entitlements.plist',
    'Package.swift',
    'Contents',
    'Sources',
])

/** Whether `path` names a module the app runs — neither a declaration, a test nor a bench. */
function isModule(path: string): boolean {
    return (
        path.endsWith('.ts') &&
        !isDeclarationFile(path) &&
        !isTestFile(path) &&
        !isBenchFile(path)
    )
}

// 36.11 — the directories above `public`, then the file's own path below it.
function publicAddress(path: string, directory: string): string {
    const above = directory.slice(0, -PUBLIC_DIRECTORY.length)
    return `/${above}${path.slice(directory.length + 1)}`
}

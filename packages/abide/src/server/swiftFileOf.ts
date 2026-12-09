import { existsSync, readFileSync, realpathSync } from 'node:fs' // bun exposes no sync existence check, file read or realpath of its own, and a checker's stand-in is answered synchronously
import { basename, dirname } from 'node:path' // bun exposes no path helpers of its own

import { NATIVE_DIRECTORY } from '#shared/NATIVE_FILES.ts'

import { buildDirectory } from './buildDirectory.ts'
import type { SwiftFile, SwiftManifest } from './swiftBridge.ts'

/** Where `swiftLibraries` writes what each `.swift` file's import is, for the app under `root`. */
export function swiftManifestPath(root: string): string {
    return `${buildDirectory(root)}/swift/bridge.json`
}

/**
 * 38.242, 38.246 — what an import of the `.swift` file at `path` is, read off the last build of the
 * app's Swift package; the refusal where the file is in none, or where the package was never built.
 */
export function swiftFileOf(path: string): SwiftFile | Error {
    let real: string
    try {
        // `native`, so a path the checker case-folded reads as the disk spells it.
        real = realpathSync.native(path)
    } catch {
        return new Error(`${path}: there is no such file.`)
    }
    let native = dirname(real)
    while (
        basename(native) !== NATIVE_DIRECTORY ||
        !existsSync(`${native}/Package.swift`)
    ) {
        if (dirname(native) === native)
            return new Error(
                `${path} is Swift outside src/${NATIVE_DIRECTORY}/Package.swift's package, and only a file of that package is imported.`,
            )
        native = dirname(native)
    }
    let manifest: SwiftManifest
    try {
        manifest = JSON.parse(
            readFileSync(swiftManifestPath(dirname(native)), 'utf8'),
        )
    } catch {
        return new Error(
            `${path} is Swift, and the app's Swift package has not been built: \`abide dev\` and \`abide native\` build it.`,
        )
    }
    return (
        manifest.files[real.slice(native.length + 1)] ?? {
            module: 'export {}\n',
            declaration: 'export {}\n',
            refusal: undefined,
        }
    )
}

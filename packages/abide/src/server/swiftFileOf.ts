import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs' // bun exposes no sync existence check, file read, realpath or stat of its own, and a checker's stand-in is answered synchronously
import { dirname } from 'node:path' // bun exposes no path helpers of its own

import { NATIVE_BUNDLE_DIRECTORY } from '#shared/NATIVE_FILES.ts'

import { buildDirectory } from './buildDirectory.ts'
import type { SwiftFile, SwiftManifest } from './swiftBridge.ts'

/** Where `swiftLibraries` writes what each `.swift` file's import is, for the app under `root`. */
export function swiftManifestPath(root: string): string {
    return `${buildDirectory(root)}/swift/bridge.json`
}

// The manifest each lookup reads, kept until its file is written again: the checker asks once per
// `.swift` import on every snapshot it takes.
const MANIFESTS = new Map<
    string,
    { modified: number; manifest: SwiftManifest }
>()

/**
 * 38.245, 38.249 — what an import of the `.swift` file at `path` is, read off the last build of the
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
    // 38.265 — the package is the one `src/native/lib/Package.swift` declares, at that path alone.
    const at = real.lastIndexOf(`/${NATIVE_BUNDLE_DIRECTORY}/`)
    const native =
        at === -1
            ? undefined
            : real.slice(0, at + NATIVE_BUNDLE_DIRECTORY.length + 1)
    if (native === undefined || !existsSync(`${native}/Package.swift`))
        return new Error(
            `${path} is Swift outside src/${NATIVE_BUNDLE_DIRECTORY}/Package.swift's package, and only a file of that package is imported.`,
        )
    let manifest: SwiftManifest
    try {
        const written = swiftManifestPath(dirname(dirname(native)))
        const modified = statSync(written).mtimeMs
        let kept = MANIFESTS.get(written)
        if (kept?.modified !== modified) {
            kept = {
                modified,
                manifest: JSON.parse(readFileSync(written, 'utf8')),
            }
            MANIFESTS.set(written, kept)
        }
        manifest = kept.manifest
    } catch {
        return new Error(
            `${path} is Swift, and the app's Swift package has not been built: \`abide dev\` and \`abide build --native\` build it.`,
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

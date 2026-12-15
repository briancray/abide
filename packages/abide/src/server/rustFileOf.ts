import { existsSync, realpathSync } from 'node:fs' // bun exposes no sync existence check or realpath of its own, and a checker's stand-in is answered synchronously
import { dirname } from 'node:path' // bun exposes no path helpers of its own

import { buildDirectory } from './buildDirectory.ts'
import { keptManifest } from './keptManifest.ts'
import { RUST_CRATE_DIRECTORY } from './RUST_CRATE.ts'
import type { RustFile, RustManifest } from './rustBridge.ts'

/** Where `rustLibrary` writes what each `.rs` file's import is, for the app under `root`. */
export function rustManifestPath(root: string): string {
    return `${buildDirectory(root)}/rust/bridge.json`
}

/**
 * 38.305, 38.310, 38.314 — what an import of the `.rs` file at `path` is, read off the last build of
 * the app's crate; the refusal where the file is in none, or where the crate was never built.
 */
export function rustFileOf(path: string): RustFile | Error {
    let real: string
    try {
        // `native`, so a path the checker case-folded reads as the disk spells it.
        real = realpathSync.native(path)
    } catch {
        return new Error(`${path}: there is no such file.`)
    }
    // 38.314 — the crate is the one `src/lib/Cargo.toml` declares, at that path alone: the nearest
    // `Cargo.toml` above the file, in the root's `lib`.
    let crate: string | undefined
    for (
        let directory = dirname(real);
        directory !== dirname(directory);
        directory = dirname(directory)
    )
        if (existsSync(`${directory}/Cargo.toml`)) {
            crate = directory
            break
        }
    if (
        crate === undefined ||
        crate.slice(crate.lastIndexOf('/') + 1) !== RUST_CRATE_DIRECTORY
    )
        return new Error(
            `${path} is Rust outside src/${RUST_CRATE_DIRECTORY}/Cargo.toml's crate, and only a file of that crate is imported.`,
        )
    let manifest: RustManifest
    try {
        manifest = keptManifest<RustManifest>(rustManifestPath(dirname(crate)))
    } catch {
        return new Error(
            `${path} is Rust, and the app's crate has not been built: \`abide dev\` and \`abide build\` build it.`,
        )
    }
    return (
        manifest.files[real.slice(crate.length + 1)] ?? {
            module: 'export {}\n',
            declaration: 'export {}\n',
            refusal: undefined,
        }
    )
}

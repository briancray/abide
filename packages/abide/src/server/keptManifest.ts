import { readFileSync, statSync } from 'node:fs' // bun exposes no sync file read or stat of its own, and a checker's stand-in is answered synchronously

// Each manifest read, kept until its file is written again: the checker asks once per `.swift` or
// `.rs` import on every snapshot it takes.
const KEPT = new Map<string, { modified: number; manifest: unknown }>()

/** The JSON a native build wrote at `path`, read once per write of it; throws where there is none. */
export function keptManifest<Manifest>(path: string): Manifest {
    const modified = statSync(path).mtimeMs
    let kept = KEPT.get(path)
    if (kept?.modified !== modified) {
        kept = { modified, manifest: JSON.parse(readFileSync(path, 'utf8')) }
        KEPT.set(path, kept)
    }
    return kept.manifest as Manifest
}

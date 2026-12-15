import { rename } from 'node:fs/promises' // bun exposes no rename of its own

/**
 * Writes `path` whole: to a name of its own beside it, then renamed over it.
 *
 * 38.66 — a reader, or a second build, finds the last complete file there and never a partial one.
 */
export async function writeWhole(
    path: string,
    content: string | Blob,
): Promise<void> {
    const partial = `${path}.${crypto.randomUUID()}.partial`
    await Bun.write(partial, content)
    await rename(partial, path)
}

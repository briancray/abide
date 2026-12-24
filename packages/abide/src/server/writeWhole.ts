import { chmod, rename } from 'node:fs/promises' // bun exposes no rename of its own, nor a mode change: `Bun.write` leaves its `mode` unread

/**
 * Writes `path` whole: to a name of its own beside it, then renamed over it.
 *
 * 38.66 — a reader, or a second build, finds the last complete file there and never a partial one.
 * `mode` is the file's permissions, the process's own default where none is given.
 */
export async function writeWhole(
    path: string,
    content: string | Blob,
    mode?: number,
): Promise<void> {
    const partial = `${path}.${crypto.randomUUID()}.partial`
    if (mode !== undefined) {
        // before the content is in it, so no other user reads it meanwhile
        await Bun.write(partial, '')
        await chmod(partial, mode)
    }
    await Bun.write(partial, content)
    await rename(partial, path)
}

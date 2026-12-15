/**
 * Writes `text` to `path` only where it differs from what is there, so a tool reading the file's
 * modification time sees no change where there is none.
 */
export async function writeChanged(path: string, text: string): Promise<void> {
    const file = Bun.file(path)
    if ((await file.exists()) && (await file.text()) === text) return
    await Bun.write(path, text)
}

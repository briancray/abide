import type { Dirent } from 'node:fs' // the entry bun's `readdir` answers
import { readdir } from 'node:fs/promises' // bun exposes no directory listing of its own

/**
 * When each file under `directory` that `matches` was last modified, as one string a rebuild
 * compares with the last build's, and those files, sorted. A directory `skipped` names — what a
 * toolchain writes there — is never entered. A native toolchain takes seconds to find nothing to
 * do, and every save of the app asks.
 */
export async function sourceStamp(
    directory: string,
    matches: (file: string) => boolean,
    skipped: ReadonlySet<string>,
): Promise<{ stamp: string; files: string[] }> {
    const files: string[] = []
    const walk = async (below: string) => {
        let entries: Dirent[]
        try {
            entries = await readdir(`${directory}/${below}`, {
                withFileTypes: true,
            })
        } catch {
            return
        }
        for (const entry of entries) {
            const file = below === '' ? entry.name : `${below}/${entry.name}`
            if (entry.isDirectory()) {
                if (!skipped.has(entry.name)) await walk(file)
            } else if (matches(file)) files.push(file)
        }
    }
    await walk('')
    files.sort()
    let stamp = ''
    for (const file of files)
        stamp += `${file}:${Bun.file(`${directory}/${file}`).lastModified}\n`
    return { stamp, files }
}

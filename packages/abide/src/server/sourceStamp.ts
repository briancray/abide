import type { Dirent } from 'node:fs' // the entry bun's `readdir` answers
import { readdir } from 'node:fs/promises' // bun exposes no directory listing of its own

import { skipped } from './placement.ts'

/**
 * When each file under `root`'s `below` that `matches` was last modified, as one string a rebuild
 * compares with the last build's, and those files below it, sorted. What every walk of the app
 * passes over (`skipped`) — what a toolchain writes there among it — is never entered. A native
 * toolchain takes seconds to find nothing to do, and every save of the app asks.
 */
export async function sourceStamp(
    root: string,
    below: string,
    matches: (file: string) => boolean,
): Promise<{ stamp: string; files: string[] }> {
    const directory = `${root}/${below}`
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
            if (skipped(entry.name, `${below}/${file}`)) continue
            if (entry.isDirectory()) await walk(file)
            else if (matches(file)) files.push(file)
        }
    }
    await walk('')
    files.sort()
    let stamp = ''
    for (const file of files)
        stamp += `${file}:${Bun.file(`${directory}/${file}`).lastModified}\n`
    return { stamp, files }
}

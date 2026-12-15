import { filesBelow } from './placement.ts'

/**
 * When each file under `root`'s `below` that `matches` was last modified, as one string a rebuild
 * compares with the last build's, and those files below it, sorted. What every walk of the app
 * passes over (`skipped`) — what a toolchain writes there among it — is never entered. A native
 * toolchain takes seconds to find nothing to do, and every save of the app asks.
 */
export function sourceStamp(
    root: string,
    below: string,
    matches: (file: string) => boolean,
): { stamp: string; files: string[] } {
    const files: string[] = []
    for (const path of filesBelow(root, below)) {
        const file = path.slice(below.length + 1)
        if (matches(file)) files.push(file)
    }
    files.sort()
    let stamp = ''
    for (const file of files)
        stamp += `${file}:${Bun.file(`${root}/${below}/${file}`).lastModified}\n`
    return { stamp, files }
}

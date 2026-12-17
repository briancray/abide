import { type FSWatcher, watch } from 'node:fs' // bun exposes no file watcher of its own
import { basename, dirname } from 'node:path' // bun exposes no path helpers of its own

const SETTLE_MILLISECONDS = 100

/**
 * Calls `changed` once each burst of writes to any of `paths` settles, until the answer is called.
 *
 * THE DIRECTORY IS WATCHED, NOT THE FILE: a certificate renewed by writing a new file and renaming it
 * over the old one leaves a watch on the old file's inode hearing nothing more.
 */
export function watchFiles(paths: string[], changed: () => void): () => void {
    const watched = new Map<string, Set<string>>()
    for (const path of paths) {
        const directory = dirname(path)
        const names = watched.get(directory) ?? new Set<string>()
        names.add(basename(path))
        watched.set(directory, names)
    }
    let settling: ReturnType<typeof setTimeout> | undefined
    const watchers: FSWatcher[] = []
    for (const [directory, names] of watched)
        watchers.push(
            watch(directory, (_event, name) => {
                if (name !== null && !names.has(name)) return
                clearTimeout(settling)
                settling = setTimeout(changed, SETTLE_MILLISECONDS)
            }),
        )
    return () => {
        clearTimeout(settling)
        for (const watcher of watchers) watcher.close()
    }
}

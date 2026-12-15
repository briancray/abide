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

const MODULES_READ = new Map<string, Promise<string>>()

/**
 * What abide's own `modules` that write a native bridge read as, so a stamp kept on disk moves when
 * abide does. A module not on disk to read moves it on every run, which only costs a build.
 */
export function modulesStamp(...modules: URL[]): Promise<string> {
    const key = modules.map((module) => module.href).join('\n')
    let read = MODULES_READ.get(key)
    if (read === undefined) {
        read = (async () => {
            let text = ''
            for (const module of modules)
                text += await Bun.file(module)
                    .text()
                    .catch(() => `${Math.random()}`)
            return `${Bun.hash(text)}\n`
        })()
        MODULES_READ.set(key, read)
    }
    return read
}

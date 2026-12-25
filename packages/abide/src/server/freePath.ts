import { existsSync } from 'node:fs' // bun has no synchronous existence check of its own

/**
 * 38.192 — `name` in `directory`, numbered as a file manager numbers a copy where the name is taken.
 */
export function freePath(directory: string, name: string): string {
    const dot = name.lastIndexOf('.')
    const stem = dot > 0 ? name.slice(0, dot) : name
    const extension = dot > 0 ? name.slice(dot) : ''
    const separator = process.platform === 'win32' ? '\\' : '/'
    let path = `${directory}${separator}${name}`
    for (let copy = 2; existsSync(path); copy += 1)
        path = `${directory}${separator}${stem} (${copy})${extension}`
    return path
}

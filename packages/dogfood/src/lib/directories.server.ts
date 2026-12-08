// WHERE THE DOCS APP AND ITS WORKSPACE ARE ON DISK, found once by walking up from this module —
// walked rather than computed from depth, because where the server's modules sit is the build's
// business.

// `node:fs` for `existsSync`: the walk is synchronous, so a render's setup can take it before its
// first byte (41.19) — an async read would answer after the page's markdown twin read it.
import { existsSync } from 'node:fs'

let workspace: string | undefined

/** The workspace's root, found once: the nearest directory above the docs app holding `docs/RULEBOOK.md`. */
export function workspaceDirectory(): string {
    if (workspace !== undefined) return workspace
    let directory = import.meta.dir
    while (!existsSync(`${directory}/docs/RULEBOOK.md`)) {
        const parent = directory.slice(0, directory.lastIndexOf('/'))
        if (parent === '' || parent === directory)
            throw new Error('docs: no workspace above the docs app')
        directory = parent
    }
    workspace = directory
    return workspace
}

/** The docs app's own directory, where its commands run and its `src` is read (40.26). */
export function docsDirectory(): string {
    return `${workspaceDirectory()}/packages/dogfood`
}

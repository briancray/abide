// WHERE THE DOCS APP AND ITS WORKSPACE ARE ON DISK, found once by walking up from this module.

import { directoryAbove } from './directoryAbove.ts'

let workspace: string | undefined

/** The workspace's root, found once: the nearest directory above the docs app holding `docs/RULEBOOK.md`. */
export function workspaceDirectory(): string {
    workspace ??= directoryAbove('docs/RULEBOOK.md')
    if (workspace === undefined)
        throw new Error('docs: no workspace above the docs app')
    return workspace
}

/** The docs app's own directory, where its commands run and its `src` is read (40.26). */
export function docsDirectory(): string {
    return `${workspaceDirectory()}/packages/dogfood`
}

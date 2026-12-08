// WHERE THE DOCS APP AND ITS WORKSPACE ARE ON DISK, read off this module's own place in the tree,
// as `MEMBER_DOCS` and `CITED_RESULTS` read theirs: the server runs from source.

const WORKSPACE = Bun.fileURLToPath(
    new URL('../../../..', import.meta.url),
).replace(/\/$/, '')

/** The workspace's root: the directory holding `docs/RULEBOOK.md`. */
export function workspaceDirectory(): string {
    return WORKSPACE
}

/** The docs app's own directory, where its commands run and its `src` is read (40.26). */
export function docsDirectory(): string {
    return `${workspaceDirectory()}/packages/dogfood`
}

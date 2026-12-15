// 38.26, 38.19 — what the server asks of an app's tree without walking it for the build: whether an
// app lies under a root, and where `abide dev` answers its public files from. The build's walk is the
// compiler's (`#compiler/appFiles.ts`); this one is `placement.ts`'s `filesBelow`, the walk every
// other reader of the tree takes.

import { filesBelow, isRpcFile, placeOf } from './placement.ts'

/**
 * The public files as the server reads them: each address, without its leading `/`, to the file.
 *
 * 38.19 — out of the source tree, where `abide dev` answers them.
 */
export function publishedUnder(
    root: string,
    published: Map<string, string>,
): Map<string, string> {
    const paths = new Map<string, string>()
    for (const [source, address] of published)
        paths.set(address.slice(1), `${root}/${source}`)
    return paths
}

/**
 * Whether an app lies under `root`: a `.abide` anywhere or an rpc file, stopping at the first.
 *
 * 38.26's question, asked of a root before anything is built from it, so asking it of a large tree
 * is as cheap as the tree allows.
 */
export function holdsApp(root: string): boolean {
    for (const path of filesBelow(root))
        if (
            path.endsWith('.abide') ||
            (isRpcFile(path) && placeOf(path) === 'address')
        )
            return true
    return false
}

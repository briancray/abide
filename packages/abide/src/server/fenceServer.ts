// 16.29 — WHAT THE BROWSER'S BUNDLE SEES OF THE SERVER: no server file, `<name>.server.<extension>`,
// no rpc file, `<name>.rpc.ts`, and no Swift or Rust (38.250, 38.311), wherever it lies, so a secret or a database client cannot
// ride into the browser by being imported from the wrong file. A handler crosses as the wrapper the
// compiler wrote in its place — an rpc file as its `rpc`'s wrapper (16.74), a private handler in
// its server block's place (16.28); this is the fence around everything else.
//
// A PLUGIN ON THE BUNDLE, NOT A REWRITE OF THE PAGES. A rewrite reaches the specifiers the compiler
// emitted; the bundle reaches every edge — a helper the page imports, importing a server file,
// included.
//
// REGISTERED AHEAD OF `abideModules`, AND IN ITS NAMESPACES: a load is answered by the first plugin
// that answers it, and a component or a file's text is loaded there rather than as a `file`.
//
// BY NAME, NOT BY PLACE: the file's own name says it, so a dependency's or a mounted package's is
// fenced as the app's own is, and a module it imports is not (36.9).

import { belowRoot } from './belowRoot.ts'
import { BRIDGED_FILE, bridgedLanguageOf } from './bridgedFileOf.ts'
import {
    COMPONENT_NAMESPACE,
    realFileOf,
    STYLE_NAMESPACE,
    TEXT_NAMESPACE,
} from './faceOf.ts'
import { ELSEWHERE_SUFFIX, RPC_FILE_SUFFIX } from './MODULE_QUERIES.ts'
import { isRpcFile, isServerFile } from './placement.ts'

// Every namespace a browser bundle loads a file of the app's in: its modules, its components, a
// file's text and a component's stylesheet.
const FENCED = ['file', COMPONENT_NAMESPACE, TEXT_NAMESPACE, STYLE_NAMESPACE]

/**
 * The bundler plugin refusing every server file to the browser's bundle.
 *
 * `root` is its real path (`appRoot`), which is how the bundler names a file. Listed before
 * `abideModules`.
 */
export function fenceServer(root: string): Bun.BunPlugin {
    // Anything whose own name could be one, a face's suffix included, decided by the file a face
    // stands for — a load it passes on falls through to the next plugin's, or the bundler's own.
    const filter = new RegExp(
        `\\.(?:server|rpc)\\.[^/]*$|${BRIDGED_FILE.source}`,
    )
    return {
        name: 'abide-fence',
        setup(build) {
            for (const namespace of FENCED)
                build.onLoad({ filter, namespace }, (args) => {
                    // 16.74 — an rpc file crosses as its wrapper, its face — 23.39 the other build's too.
                    if (
                        args.path.endsWith(RPC_FILE_SUFFIX) ||
                        args.path.endsWith(ELSEWHERE_SUFFIX)
                    )
                        return undefined
                    const path = realFileOf(args.path)
                    const native = bridgedLanguageOf(path)
                    if (
                        native === undefined &&
                        !isServerFile(path) &&
                        !isRpcFile(path)
                    )
                        return undefined
                    const dependency = path.lastIndexOf('/node_modules/')
                    const below = belowRoot(root, path)
                    const shown =
                        below !== path
                            ? below
                            : dependency === -1
                              ? path
                              : path.slice(dependency + 1)
                    throw new Error(
                        native !== undefined
                            ? `abide: ${shown} is ${native.name}, which runs on the server, and the browser's bundle imports it: import it from an rpc file or a <script server>. RULEBOOK ${native.fenced}.`
                            : `abide: ${shown} is ${isRpcFile(path) ? 'an rpc file no address directory holds' : 'a server file'}, and the browser's bundle imports it. RULEBOOK 16.29.`,
                    )
                })
        },
    }
}

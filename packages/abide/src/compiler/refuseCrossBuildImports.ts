// 23.38 — WHAT ONE BUILD ALONE CARRIES IS IMPORTED FROM THAT BUILD ALONE. A module outside a build
// directory is in every build, so an import of one under it reaches a file the other build never
// has; and a module in one build directory reaching into the other's crosses the same line from the
// other side.
//
// READ ONCE, IN THE LAYOUT, because the layout is the one pipeline `abide build`, `abide dev` and
// `abide check` all walk (`compiled`): a refusal here is a build's error and a check's finding at the
// same file (38.33). OFF THE SOURCE, NOT THE BUNDLE: the bundle of the build being made never holds the
// other build's files, so an edge into them is a missing module there rather than this refusal, and a
// check bundles nothing.
//
// 23.39 — SAVE AN RPC FILE OF THE WEB BUILD, imported from any module the web build does not alone
// carry: the web build is the one every other reaches over the network, so in the build being laid out
// the importer is handed a stand-in reaching it (`elsewhere`), never the file's body, and the edge
// carries none of its code. Collected into `reached` rather than refused. In the web build itself the
// shared importer's edge is the file's own. Nothing reaches the other way: the Mac app and
// the Linux build listen on their owner's machine (36.25).

import { dirname, relative as relativeTo } from 'node:path' // bun exposes no path helpers of its own

import { bridgedLanguageOf } from '#server/bridgedFileOf.ts'
import { isRpcFile, platformOf } from '#server/placement.ts'
import type { Build } from '#shared/BUILDS.ts'

import type { Diagnostics } from './Diagnostics.ts'
import type { Resolve } from './resolverIn.ts'

const SCANNER = new Bun.Transpiler({ loader: 'ts' })

/**
 * Refuses into `refusals`, at `importer`, each import in `texts` that reaches a file under a build
 * directory `importer` is not in, naming both.
 *
 * `importer` is the file's path below `root`; `texts` its script bodies, or its whole text for a
 * module. A type-only import is no edge: it is erased before anything runs. A specifier that does
 * not resolve, or lands outside the root, is not this refusal's. An rpc file of the web build is put
 * in `reached`, by its path below `root`, where `build` is another (23.39).
 */
export function refuseCrossBuildImports(
    root: string,
    importer: string,
    texts: readonly string[],
    resolve: Resolve,
    refusals: Diagnostics,
    reached: Map<string, Build>,
    build: Build,
): void {
    const own = platformOf(importer)
    const from = dirname(`${root}/${importer}`)
    const refused = new Set<string>()
    for (const text of texts) {
        let imports: ReturnType<typeof SCANNER.scanImports>
        try {
            imports = SCANNER.scanImports(text)
        } catch {
            // What does not parse is the parser's or the checker's to report, at its line.
            continue
        }
        for (const { path: specifier } of imports) {
            const target = resolve(specifier, from)
            if (target === undefined) continue
            const below = relativeTo(root, target)
            if (below.startsWith('..') || below.startsWith('/')) continue
            const carried = platformOf(below)
            if (carried === undefined || carried === own) continue
            if (carried === 'web' && isRpcFile(below)) {
                if (build !== 'web') reached.set(below, carried)
                continue
            }
            if (refused.has(below)) continue
            refused.add(below)
            refusals.at(
                importer,
                new Error(
                    `abide: ${importer} imports ${below}, which the ${carried} platform alone carries, ${own === undefined ? 'from a file every build carries' : `from the ${own} platform's own`}. Move what both need outside every platform directory, or move ${importer} into src/${carried}/. RULEBOOK ${bridgedLanguageOf(below)?.carried ?? '23.38, 23.39'}.`,
                ),
            )
        }
    }
}

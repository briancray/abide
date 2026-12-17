// THE UNBUNDLED BUILD: the compilation, the client bundle and the public files of one build, written
// into its own directory below `out` (38.269). It is what the executable `abide build` writes
// carries (38.5), what the shell, `call`, `openapi` and `mcp` boot (38.100), and what `createApp`
// boots under `bun test` (42.16) — run in a process of its own by `unbundledBuild.ts`.

import { mkdir, rename, rm } from 'node:fs/promises' // bun exposes no directory creation, rename or recursive directory removal of its own
import { dirname } from 'node:path' // bun exposes no path helpers of its own

import { type BuildFiles, markBuild, unmarkedBuild } from '#server/appBuild.ts'
import { ENCODING_SUFFIX } from '#server/CLIENT_BUILD.ts'
import { type ClientBundle, clientBundle } from '#server/clientBundle.ts'
import { BROTLI_MAX_QUALITY, brotliOffLoop } from '#server/compressAnswer.ts'
import { namesUnder } from '#server/namesUnder.ts'
import { rustLibrary } from '#server/rustLibrary.ts'
import { writeWhole } from '#server/writeWhole.ts'
import type { Build } from '#shared/BUILDS.ts'

import {
    type AppChecker,
    compilationOf,
    compileApp,
    type CompiledApp,
} from './compileApp.ts'
import { printDiagnoses } from './Diagnostics.ts'

/**
 * The build `made` of the app at `root`, written below `out`; answers the app it built, or
 * `undefined` where there was nothing under `root`.
 * `say` is where its summary goes; `kept` is a checker the caller holds across several builds and
 * closes itself.
 */
export async function writeBuild(
    { root, out }: { root: string; out: string },
    say: (line: string) => void,
    made: Build,
    kept?: AppChecker,
): Promise<CompiledApp | undefined> {
    process.env.NODE_ENV ??= 'production'
    // 38.66 — what this build may remove is only what was written before it began.
    const began = Date.now()
    // 38.100 — before anything can fail, so a build that fails leaves no build.
    const files = await unmarkedBuild(out, made)
    // 38.313 — the crate first, since each `.rs` import is the module its build writes.
    await rustLibrary(root)
    const app = await compileApp(root, kept, made)
    printDiagnoses(app.warnings, console.warn)
    if (
        Object.keys(app.files).length === 0 &&
        Object.keys(app.rpcFiles).length === 0
    ) {
        say(`abide build: no .abide sources or rpc files under ${root}`)
        return undefined
    }
    // 38.6 — THE COMPILATION, KEPT WHOLE: the executable's `start` serves every `.abide` out of it at the
    // file's own path, with no compiler, and a module's imports resolve from the source they name.
    const compilation = compilationOf(app)
    // 36.10 — the directories above `public` and the path below it ARE the address.
    // `src/public/favicon.ico` answers at `/favicon.ico`, and nothing declares that anywhere.
    await writeClient(
        files,
        await clientBundle(root, compilation, app.published, 'build'),
        began,
    )
    // An app's static files are its own whether or not it has a page yet.
    const copied = await copyPublic(root, files, app.published, began)
    await markBuild(files, compilation)
    say(
        `abide build: ${app.sources} source(s), ${copied} public file(s) -> ${files.directory}`,
    )
    return app
}

/**
 * Copies the app's public files into the build output, each at its address, and returns how many.
 *
 * 38.18 — every `public` directory, copied into the built output at the address each file is
 * answered at, so the executable's `start` reads the address off the output's own layout. Copied rather than
 * left where it is, so the executable's `start` answers out of what the build produced and an app moving a
 * file after a build cannot change what is served.
 */
async function copyPublic(
    root: string,
    files: BuildFiles,
    published: Map<string, string>,
    began: number,
): Promise<number> {
    const copies: Promise<void>[] = []
    const produced = new Set<string>()
    // 36.11 — the bytes as authored. `Bun.write` of a `BunFile` is a copy and not a re-encode.
    for (const [source, address] of published) {
        produced.add(address.slice(1))
        copies.push(
            writeWhole(
                `${files.published}${address}`,
                Bun.file(`${root}/${source}`),
            ),
        )
    }
    await Promise.all(copies)
    // 38.66 — a public file the app no longer has is no longer answered.
    await pruneStale(files.published, produced, began)
    return published.size
}

/**
 * Writes the client bundle (`clientBundle`) into the build, with its manifest and precompressed copies.
 *
 * 38.5 — the manifest beside the bundle, and every file in each encoding (`precompressed`). AN APP
 * OF HANDLERS ALONE is written no client, and its manifest anyway, so the executable's `start` reads one shape
 * whatever the app holds.
 */
async function writeClient(
    files: BuildFiles,
    bundle: ClientBundle,
    began: number,
): Promise<void> {
    const { client } = files
    // 38.66 — STAGED, THEN MOVED IN FILE BY FILE. A second build into the same `out` — or `abide
    // start` serving it — read a chunk half written, and emptying `client/` first took the one it
    // was serving away. Every name but the manifest's is a hash of what it holds, so two builds of
    // one tree move in the same bytes under the same names.
    const staging = `${dirname(client)}/.staging-${crypto.randomUUID()}`
    try {
        const written: Promise<void>[] = []
        for (const [name, { bytes }] of bundle.files)
            written.push(precompressed(`${staging}/${name}`, bytes))
        await Promise.all(written)
        const produced = new Set<string>()
        const moves: Promise<void>[] = []
        for (const name of namesUnder(staging)) {
            produced.add(name)
            moves.push(
                mkdir(dirname(`${client}/${name}`), { recursive: true }).then(
                    () => rename(`${staging}/${name}`, `${client}/${name}`),
                ),
            )
        }
        await Promise.all(moves)
        await pruneStale(client, produced, began)
        await writeWhole(files.manifest, JSON.stringify(bundle.manifest))
    } finally {
        await rm(staging, { recursive: true, force: true })
    }
}

/**
 * Writes `bytes` to `path`, and brotli and gzip copies of them beside it.
 *
 * 38.5 — EVERY FILE THE BUNDLE WROTE, BESIDE ITSELF IN EACH OF `ENCODING_SUFFIX`'s ENCODINGS, at
 * the highest level each has. The price is paid here once, where a server compressing per request
 * would pay it on every response or settle for a worse level to keep the response fast.
 *
 * ALL AT ONCE. The async brotli runs off the main thread, so the files compress side by side
 * rather than one after another — brotli at 11 is most of what this step costs.
 */
async function precompressed(
    path: string,
    bytes: Uint8Array<ArrayBuffer>,
): Promise<void> {
    const brotli = await brotliOffLoop(bytes, BROTLI_MAX_QUALITY)
    await Promise.all([
        Bun.write(path, bytes),
        Bun.write(path + ENCODING_SUFFIX.br, brotli),
        Bun.write(
            path + ENCODING_SUFFIX.gzip,
            Bun.gzipSync(bytes, { level: 9 }),
        ),
    ])
}

/**
 * Removes from `directory` what this build did not produce.
 *
 * A CHUNK WHOSE HASH CHANGED leaves the old one behind otherwise, and the directory is the union of
 * every build ever run into it — and the cost is not disk: a grep over the built output answers about
 * code no page loads. 38.66 — only what was written before this build began: anything newer is a
 * concurrent build's, and its manifest may name it.
 */
async function pruneStale(
    directory: string,
    produced: ReadonlySet<string>,
    began: number,
): Promise<void> {
    const stale: Promise<void>[] = []
    // A file gone since the scan reads as last written in the far future, and is left alone.
    for (const name of namesUnder(directory))
        if (
            !produced.has(name) &&
            Bun.file(`${directory}/${name}`).lastModified < began
        )
            stale.push(rm(`${directory}/${name}`, { force: true }))
    await Promise.all(stale)
}

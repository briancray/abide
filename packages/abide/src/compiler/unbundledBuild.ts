// THE UNBUNDLED BUILD AS A PROCESS: `bun unbundledBuild.ts --root <app> --out <dir> [--web|--macos]` writes
// one build of the app into its directory below `out` (38.269), and nothing else. It is what a
// process that may not import the compiler spawns — the server seam's test build (42.16) and the
// tests that serve an app — where `abide build` would compile an executable nobody runs.

import { resolve } from 'node:path' // bun exposes no path helpers of its own
import { parseArgs } from 'node:util' // bun exposes no argv parser of its own yet

import { appRoot } from '#server/createApp.ts'
import { BUILDS } from '#shared/BUILDS.ts'

import { BuildRefusal } from './BuildRefusal.ts'
import { writeBuild } from './writeBuild.ts'

const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
        root: { type: 'string' },
        out: { type: 'string' },
        web: { type: 'boolean' },
        macos: { type: 'boolean' },
    },
})
if (values.root === undefined || values.out === undefined) {
    console.error('unbundledBuild: --root and --out are both required.')
    process.exit(1)
}
try {
    await writeBuild(
        // Absolute and real, as `abide` resolves `--root` (38.25): every path the build derives is
        // read off the root, and a relative one lands the client entry nowhere the document names.
        { root: appRoot(values.root) as string, out: resolve(values.out) },
        console.log,
        BUILDS.find((build) => values[build] === true) ?? 'web',
    )
} catch (thrown) {
    // 38.139 — a build that stops on a refusal says what it refused, and fails.
    if (!(thrown instanceof BuildRefusal)) throw thrown
    console.error(thrown.message)
    process.exit(1)
}

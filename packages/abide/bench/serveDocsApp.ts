// THE DOCS, BUILT AND SERVED, for what drives them from the outside: `bun run bench:share`
// (`nameTheShare.ts`) navigates between real docs addresses and prices the layers of each op, and
// `scripts/packDocs.ts` reads `/abide.md` off them for the published package.
//
// A SUBPROCESS RUNNING THE REAL COMMAND. The docs are an abide app now, so what a script drives
// has to be a served build over `abide build`'s output — a second server reading the same files
// would be a second answer to "what does this address serve", and the whole point of driving the
// built app is that a card measured here is the card a reader gets.

// The CLI-driving helpers are the framework tests' own: the bench and `packDocs` reuse them so
// "build, start on port 0, read the origin back" has one spelling, not a second to disagree with.
import { spawned } from '@abide/harness/gate'

import { startApp } from '../tests/builtApp.ts'

const DOGFOOD = Bun.fileURLToPath(new URL('../../dogfood/', import.meta.url))

/** Two starters' executables, the member docs and the docs' build, one after another. */
const BUILD_DEADLINE = 300_000

export type DocsApp = {
    /** The origin a served build bound, with no trailing slash. */
    origin: string
    stop: () => void
}

/**
 * Builds the docs app, starts a served build on it, and returns its origin and a stop.
 *
 * `--port 0` and the address read back off stdout: this runs beside whatever else a developer has
 * bound, and a fixed port is the one way a script that works alone fails on a busy machine.
 */
export async function serveDocsApp(): Promise<DocsApp> {
    // The docs' own `build` script, so a step it gains is a step here: the starters the home page
    // reads and the member docs are written ahead of the build.
    const built = await spawned(['bun', 'run', 'build'], {
        cwd: DOGFOOD,
        deadline: BUILD_DEADLINE,
    })
    if (built.exitCode !== 0)
        throw new Error(`the docs' build failed: ${built.stderr}`)
    const { base, stop } = await startApp(
        `${DOGFOOD}src`,
        process.env,
        `${DOGFOOD}.abide`,
        // What that script builds, where the docs have a Mac build a command given no flag would serve.
        ['--web'],
    )
    return { origin: base, stop }
}

import { existsSync, rmSync } from 'node:fs' // bun has no sync exists/rm of its own
import { join } from 'node:path' // bun has no path helpers of its own

import { test } from '@playwright/test'
import type { Subprocess } from 'bun'

import { addressOf } from '../tests/builtApp.ts'

// NOT `tests/builtApp.ts`'s `serveApp`, though it does the same three steps, because the invariants
// differ: a spec's app sits in a directory it NAMES (one per playwright project) so it can rebuild
// and restart it in place on the port it had; the CLI may be another checkout's (`repo`); and the
// spec owns the server process — pausing it, killing it — where `startApp` keeps it and its mkdtemp
// directory is a bun:test hook's to remove.
const REPO = Bun.fileURLToPath(new URL('../../../', import.meta.url))
const cliOf = (repo: string): string =>
    join(repo, 'packages/abide/bin/abide.ts')
// The unbundled build alone; a checkout from before it was a script of its own builds through
// `abide build`, which wrote the unbundled build then.
const builderOf = (repo: string): string[] => {
    const script = join(repo, 'packages/abide/src/compiler/unbundledBuild.ts')
    return existsSync(script) ? [script] : [cliOf(repo), 'build']
}

/**
 * An app of `files` — paths below its root, `#src/*` resolving there — written fresh to
 * `.test-modules/<directory>`, built, and started on a free port under `env` over this process's
 * environment. Answers the address the banner names and the server, which the spec stops (or
 * pauses) itself, and the app's root, for `startedFixture` to start it again.
 *
 * A directory per playwright PROJECT is the caller's to name: a spec runs in both engines at once,
 * and two projects building into one tree is a reader catching the other's build half-written.
 *
 * `repo` is the checkout whose CLI builds and serves it, and whose `.test-modules` it is written to,
 * so `@abide/abide` resolves to that checkout's framework — a bench comparing two checkouts.
 */
export async function servedFixture(
    directory: string,
    files: Record<string, string>,
    env: Record<string, string> = {},
    repo = REPO,
): Promise<{
    app: string
    base: string
    server: Subprocess
    packageName: string
}> {
    const app = join(repo, `.test-modules/${directory}`)
    const packageName = `${directory}-fixture`
    rmSync(app, { recursive: true, force: true })
    await writeFixture(app, {
        'package.json': JSON.stringify({
            name: packageName,
            type: 'module',
            imports: { '#src/*': './*' },
        }),
        ...files,
    })
    await buildFixture(app, repo)
    return { app, packageName, ...(await startedFixture(app, env, 0, repo)) }
}

/**
 * `servedFixture` for a whole spec file: `files` served from `e2e-<name>-<project>` before its first
 * test and stopped after its last. The answer's `base` is the address once the suite's first test
 * runs, and `packageName` the name its `package.json` gives it — read them inside a test, never at
 * the top of the file.
 *
 * It sets the FILE to one worker per project: `fullyParallel` would hand a file's tests to two
 * workers of one project, and each would build into the one tree its `beforeAll` names.
 */
export function servedForSuite(
    name: string,
    files: Record<string, string>,
    env: Record<string, string> = {},
): { base: string; packageName: string } {
    test.describe.configure({ mode: 'default' })
    const served = { base: '', packageName: '' }
    let server: Subprocess | undefined
    // Playwright's "no fixtures" spelling — see `routing.spec.ts`.
    test.beforeAll(async ({}, testInfo) => {
        ;({
            base: served.base,
            packageName: served.packageName,
            server,
        } = await servedFixture(
            `e2e-${name}-${testInfo.project.name}`,
            files,
            env,
        ))
    })
    test.afterAll(() => {
        server?.kill()
    })
    return served
}

/** Writes `files` below `app`, over what is there; `Bun.write` makes the directories. */
export async function writeFixture(
    app: string,
    files: Record<string, string>,
): Promise<void> {
    for (const [path, text] of Object.entries(files))
        await Bun.write(`${app}/${path}`, text)
}

/** The unbundled build of `app`, which the served build serves. */
export async function buildFixture(app: string, repo = REPO): Promise<void> {
    await Bun.$`${process.execPath} ${builderOf(repo)} --root ${app} --out ${app}/.abide`
        .cwd(repo)
        .quiet()
}

/**
 * `abide` with no command over the build `app` holds, its input closed so it keeps serving (38.55), under `env`, on `port` — `0` for a free one. A spec that
 * restarts an app on the address it had passes that address's port, since a browser keeps a service
 * worker per origin.
 */
export async function startedFixture(
    app: string,
    env: Record<string, string> = {},
    port = 0,
    repo = REPO,
): Promise<{ base: string; server: Subprocess }> {
    const server = Bun.spawn(
        [
            process.execPath,
            cliOf(repo),
            '--root',
            app,
            '--out',
            `${app}/.abide`,
            '--port',
            String(port),
        ],
        {
            cwd: repo,
            env: { ...process.env, ...env },
            stdin: 'ignore',
            stdout: 'pipe',
            stderr: 'inherit',
        },
    )
    // stderr is inherited, so there is nothing for a failed boot to add from it.
    return {
        base: await addressOf(server, () => Promise.resolve('')),
        server,
    }
}

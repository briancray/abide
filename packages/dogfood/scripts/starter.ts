// THE STARTER THE HOME PAGE RUNS: exactly what `abide scaffold` writes, scaffolded fresh into
// `.starter` and built, so `scripts/front.ts` can start it. Run ahead of the docs' own build and dev,
// so the starter shown is always the one this checkout's scaffold writes.
import { rm } from 'node:fs/promises' // bun has no recursive remove of its own

const DOGFOOD = new URL('..', import.meta.url).pathname
const ABIDE = new URL('../../abide/bin/abide.ts', import.meta.url).pathname
const STARTER = '.starter'

// A scaffold skips a file already there (38.1), so last build's files are removed rather than kept.
await rm(`${DOGFOOD}${STARTER}`, { recursive: true, force: true })
for (const [argv, cwd] of [
    [['bun', ABIDE, 'scaffold', STARTER], DOGFOOD],
    [['bun', ABIDE, 'build'], `${DOGFOOD}${STARTER}`],
] as const) {
    const run = Bun.spawn([...argv], { cwd, stdout: 'ignore', stderr: 'pipe' })
    if ((await run.exited) !== 0)
        throw new Error(
            `starter: ${argv.join(' ')} failed\n${await new Response(run.stderr).text()}`,
        )
}

// 38.108 — every address the starter answers and the file answering it, as `abide routes` prints
// them, beside the build: what the home page's editor reads each file's addresses off.
const routes = Bun.spawn(['bun', ABIDE, 'routes'], {
    cwd: `${DOGFOOD}${STARTER}`,
    stdout: 'pipe',
    stderr: 'pipe',
})
const printed = await new Response(routes.stdout).text()
if ((await routes.exited) !== 0)
    throw new Error(
        `starter: abide routes failed\n${await new Response(routes.stderr).text()}`,
    )
await Bun.write(`${DOGFOOD}${STARTER}/.abide/routes.txt`, printed)

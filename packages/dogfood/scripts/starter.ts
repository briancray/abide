// THE STARTERS THE HOME PAGE RUNS: exactly what `abide scaffold` writes — the least an app is, and
// with `--todo` the todo app — each scaffolded fresh into `.starters/<name>` and built as its web
// executable, so `scripts/front.ts` can start it. Run ahead of the docs' own build and dev, so the starters shown are
// always the ones this checkout's scaffold writes.
import { mkdir, rm } from 'node:fs/promises' // bun has no recursive remove or make of its own

import { STARTERS } from '../src/lib/STARTERS.ts'

const DOGFOOD = Bun.fileURLToPath(new URL('..', import.meta.url))
const ABIDE = Bun.fileURLToPath(
    new URL('../../abide/bin/abide.ts', import.meta.url),
)
const ROOT = `${DOGFOOD}.starters`

async function ran(
    argv: string[],
    cwd: string,
    stdout: 'ignore' | 'pipe' = 'ignore',
) {
    const run = Bun.spawn(argv, { cwd, stdout, stderr: 'pipe' })
    const printed =
        stdout === 'pipe' ? await new Response(run.stdout).text() : ''
    if ((await run.exited) !== 0)
        throw new Error(
            `starter: ${argv.join(' ')} failed\n${await new Response(run.stderr).text()}`,
        )
    return printed
}

// A scaffold skips a file already there (38.1), so last build's files are removed rather than kept.
await rm(ROOT, { recursive: true, force: true })
await mkdir(ROOT, { recursive: true })
for (const { name, flags } of STARTERS) {
    await ran(['bun', ABIDE, 'scaffold', name, ...flags], ROOT)
    await ran(['bun', ABIDE, 'build', '--web'], `${ROOT}/${name}`)
    // 38.108 — every address the starter answers and the file answering it, as `abide routes` prints
    // them, beside the build: what the home page's editor reads each file's addresses off.
    const printed = await ran(
        ['bun', ABIDE, 'routes'],
        `${ROOT}/${name}`,
        'pipe',
    )
    await Bun.write(`${ROOT}/${name}/.abide/routes.txt`, printed)
}

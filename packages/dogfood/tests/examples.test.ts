// THE DOCS APP PASSES ITS OWN TESTS, run from its own directory under its own `bunfig.toml`, which
// compiles its `.abide`. A page's Tests and the assistant's results tool show what these report, so
// a red one here is a page claiming a case its own examples fail (40.25). Its check is `bun run typecheck`'s.

import { expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { DOGFOOD } from './docsPages.ts'

// The suite mounts every example a page tests, past `spawned`'s 60 s on a CI runner, and still
// inside this test's own 120 s, so a hang fails naming the command.
test('the docs app passes its own tests', async () => {
    // THREE WORKERS: the gate has eight of its own, and three finish this as soon as eight do.
    // Its `test` script, which runs the files in parallel and isolates each one: an example's
    // data lives in memory, and a file that changed it must not leave the next one a changed one.
    const tested = await spawned(
        ['bun', 'run', 'test', '--parallel=3', '--timeout=120000'],
        {
            cwd: DOGFOOD,
            deadline: 110_000,
        },
    )
    expect(tested.exitCode, tested.stderr).toBe(0)
})

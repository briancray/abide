// THE DOCS APP PASSES ITS OWN TESTS AND ITS OWN CHECK, run from its own directory under its own
// `bunfig.toml`, which compiles its `.abide`. A page's Tests and the assistant's results tool show
// what these report, so a red one here is a page claiming a case its own examples fail (40.25).

import { expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { DOGFOOD } from './docsPages.ts'

// A process each: the suite mounts every example a page tests, past `spawned`'s 60 s on a CI runner,
// and still inside this test's own 120 s, so a hang fails naming the command.
test.concurrent(
    'the docs app passes its own tests',
    async () => {
        // Its `test` script, which runs the files in parallel and isolates each one: an example's
        // data lives in memory, and a file that changed it must not leave the next one a changed one.
        const tested = await spawned(['bun', 'run', 'test'], {
            cwd: DOGFOOD,
            deadline: 110_000,
        })
        expect(tested.exitCode, tested.stderr).toBe(0)
    },
    120_000,
)

test.concurrent(
    'the docs app passes its own check',
    async () => {
        const checked = await spawned(['bun', 'run', 'check'], {
            cwd: DOGFOOD,
            deadline: 110_000,
        })
        expect(checked.exitCode, checked.stdout + checked.stderr).toBe(0)
    },
    120_000,
)

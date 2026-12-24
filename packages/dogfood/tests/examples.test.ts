// THE DOCS APP PASSES ITS OWN TESTS, run from its own directory under its own `bunfig.toml`, which
// compiles its `.abide`. A page's Tests and the assistant's results tool show what these report, so
// a red one here is a page claiming a case its own examples fail (40.25). Its check is `bun run typecheck`'s.

import { expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { DOGFOOD } from './docsPages.ts'

// IN THIRDS, a test each: the suite mounts every example a page tests, and as one test it outgrew the
// gate's deadline on a loaded machine. Each is past `spawned`'s 60 s there and still inside that
// deadline, so a hang fails naming the command.
test.each(['1/3', '2/3', '3/3'])(
    'the docs app passes its own tests — %s',
    async (shard) => {
        // THREE WORKERS: the gate has eight of its own, and three finish this as soon as eight do.
        // Its `test` script, which runs the files in parallel and loads each one's modules afresh: an
        // example's data lives in a module, and a file that changed it must not leave the next one a changed
        // one. A fresh global object for each as well took 37 s where this takes 15.
        const tested = await spawned(
            [
                'bun',
                'run',
                'test',
                '--parallel=3',
                '--timeout=100000',
                `--shard=${shard}`,
            ],
            { cwd: DOGFOOD, deadline: 110_000 },
        )
        expect(tested.exitCode, tested.stderr).toBe(0)
    },
)

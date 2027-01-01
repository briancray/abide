#!/usr/bin/env bun
// AN AGENT THAT LEAVES A COMMAND RUNNING, as Claude Code's shell does: in a session of its own, whose
// shell exits at once, so the command's parent is pid 1 before the turn is over. It writes the command's
// pid to `$FAKE_LEFT`, and then ends its turn, or where the prompt holds `hang` waits to be ended.
//
// Where the prompt holds `stubborn`, the command ignores being told to end.

import { readLines } from '../../src/readLines.ts'

for await (const line of readLines(Bun.stdin.stream())) {
    const command = line.includes('stubborn')
        ? `trap "" TERM; while :; do sleep 0.1; done`
        : 'sleep 1000'
    const shell = Bun.spawn(
        ['sh', '-c', `(${command}) >/dev/null 2>&1 & echo $!`],
        { detached: true, stdout: 'pipe' },
    )
    const left = await new Response(shell.stdout).text()
    await shell.exited
    await Bun.write(process.env.FAKE_LEFT as string, left.trim())
    if (!line.includes('hang'))
        process.stdout.write(
            `${JSON.stringify({ type: 'result', subtype: 'success', is_error: false })}\n`,
        )
}

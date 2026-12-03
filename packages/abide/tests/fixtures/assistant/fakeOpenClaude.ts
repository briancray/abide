#!/usr/bin/env bun
// A CLAUDE CODE THAT TAKES MESSAGE AFTER MESSAGE, as the real one does while its stdin is open, and says
// of each `pid=<pid> n=<how many it has taken> heard=<the message's words>`. Each start appends its
// arguments to `$FAKE_STARTS`, one line of JSON. The last line of a message steers it: `hang` never
// answers, `site` first calls `post_invoices_whoami` through the bridge and says what it answered,
// `slow` takes a second, `call <tool> [background]` says it called that tool, `helper [unfinished]`
// starts a helper agent in the foreground that calls a tool of its own in the background and answers
// `HELPER` — its task ended, or not, by the time the turn does — `fail` is an error,
// `stray` writes an event of no turn once it has answered, `die` exits once it has answered, and
// `doomed` exits as its next message reaches it.

import { appendFileSync } from 'node:fs' // bun has no append to a file it did not open

import { readLines } from '../../../../bridge/src/readLines.ts'
import { said } from './runs.ts'

const args = process.argv.slice(2)
const config = (await Bun.file(
    args[args.lastIndexOf('--mcp-config') + 1] as string,
).json()) as { mcpServers: { app: { url: string } } }
appendFileSync(
    process.env.FAKE_STARTS as string,
    `${JSON.stringify({ pid: process.pid, args, cwd: process.cwd() })}\n`,
)

const print = (line: unknown): void => {
    process.stdout.write(`${JSON.stringify(line)}\n`)
}
let taken = 0
let doomed = false
for await (const line of readLines(Bun.stdin.stream())) {
    if (line === '') continue
    const { message } = JSON.parse(line) as {
        message: { content: { text?: string }[] }
    }
    if (doomed) process.exit(1)
    taken++
    const heard = message.content.map((block) => block.text ?? '').join('')
    const told = heard.split('\n').at(-1) as string
    if (told.startsWith('hang')) {
        print({ type: 'stream_event', event: said('x', 1, 1)[0] })
        continue
    }
    if (told.startsWith('slow')) await Bun.sleep(1000)
    if (told.startsWith('fail')) {
        print({ type: 'result', is_error: true, result: 'it failed' })
        continue
    }
    let answered = ''
    if (told.startsWith('site')) {
        const reply = await fetch(config.mcpServers.app.url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                jsonrpc: '2.0',
                id: taken,
                method: 'tools/call',
                params: { name: 'post_invoices_whoami', arguments: {} },
            }),
        })
        answered = ` site=${reply.status === 200 ? ((await reply.json()) as { result: { content: { text: string }[] } }).result.content[0]?.text : reply.status}`
    }
    doomed = told.startsWith('doomed')
    const [called, name, how] = told.split(' ')
    if (called === 'call')
        print({
            type: 'assistant',
            message: {
                content: [
                    {
                        type: 'tool_use',
                        id: 'toolu_1',
                        name,
                        input:
                            how === 'background'
                                ? { run_in_background: true }
                                : {},
                    },
                ],
            },
        })
    if (called === 'task') print({ type: 'system', subtype: 'task_started' })
    if (called === 'helper') {
        const helper = (line: object): void =>
            print({ ...line, parent_tool_use_id: 'toolu_1' })
        print({
            type: 'assistant',
            message: {
                content: [
                    {
                        type: 'tool_use',
                        id: 'toolu_1',
                        name: 'Agent',
                        input: {},
                    },
                ],
            },
        })
        print({ type: 'system', subtype: 'task_started', task_id: 't1' })
        helper({
            type: 'assistant',
            message: {
                content: [
                    {
                        type: 'tool_use',
                        id: 'toolu_h',
                        name: 'Bash',
                        input: { run_in_background: true },
                    },
                ],
            },
        })
        helper({
            type: 'user',
            message: {
                content: [
                    {
                        type: 'tool_result',
                        tool_use_id: 'toolu_h',
                        content: 'HELPER',
                    },
                ],
            },
        })
        if (name !== 'unfinished')
            print({
                type: 'system',
                subtype: 'task_updated',
                task_id: 't1',
                patch: { status: 'completed' },
            })
    }
    for (const event of said(
        `pid=${process.pid} n=${taken}${answered} heard=${heard}`,
        1,
        1,
    ))
        print({ type: 'stream_event', event })
    print({ type: 'result', subtype: 'success', is_error: false })
    if (told.startsWith('stray'))
        print({ type: 'stream_event', event: said('stray', 1, 1)[0] })
    if (told.startsWith('die')) process.exit(0)
}

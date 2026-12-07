import { expect, test } from 'bun:test'

import { log } from '@abide/abide'
import { createApp } from '@abide/abide/server'

const load = () => new Request('http://docs.invalid/operating/trace/load?id=1')

// THE REVERT: drop `{ timing: true }` from `notify`'s span, and server-timing names no `notify`.
test('every line one request wrote carries its one trace — 24.1, 24.6', async () => {
    await using app = await createApp()
    const answer = await app.fetch(load())
    const { trace } = await answer.json()
    const lines: string[] = []
    for (const record of log.records.get())
        if (record.trace === trace) lines.push(record.message)
    // The access line is the trace's too, written once the answer has gone, so it may not be in yet.
    if (lines.length === 4)
        expect(lines[3]).toMatch(/^GET \/operating\/trace\/load 200 /)
    expect(lines.slice(0, 3)).toEqual([
        'item 1 loaded',
        expect.stringMatching(/^notify [\d.]+ms$/),
        'told about item 1',
    ])
    // The span joins the answer's server-timing under its name.
    expect(answer.headers.get('server-timing')).toContain('notify')
    // A second request is a second trace.
    const again = await (await app.fetch(load())).json()
    expect(again.trace).not.toBe(trace)
}, 60_000)

import { expect, test } from 'bun:test'
import { existsSync } from 'node:fs' // bun asks a file whether it is there, not a directory

import { spawned } from '@abide/harness/gate'

import { serveTurns, type TurnReport } from '../src/serveTurns.ts'

// THE REVERT: with `beforeTurn` awaited outside the `try`, as a turn once had it, a readying that fails
// reports nothing and leaves the turn registered — 0 of the 2 reports here.
test('a turn and a call whose readying fails are each reported failed — 44.21', async () => {
    const reports: TurnReport[] = []
    const core = serveTurns({
        site: 'http://127.0.0.1:1',
        agent: () => ({ name: 'claudeCode', command: 'claude' }),
        args: () => [],
        full: false,
        report: (report) => reports.push(report),
        say: () => {},
        beforeTurn: () => Promise.reject(new Error('unreadable')),
    })
    try {
        core.take({
            type: 'turn',
            id: 't',
            prompt: [],
            config: {} as never,
            maxTurns: 1,
        })
        core.take({ type: 'call', id: 'c', name: 'tool', input: {} } as never)
        await Bun.sleep(0)
        await Bun.sleep(0)
        expect(reports).toEqual([
            { type: 'fail', turn: 't', message: 'unreadable' },
            { type: 'fail', turn: 'c', message: 'unreadable' },
        ])
    } finally {
        core.stop()
    }
})

// 44.30 — A DIRECTORY MADE AS THE SIGNAL COMES, which no run or server holds yet. THE REVERT: drop
// `removeEveryScratchDirectory` from the bridge's signal handler; it still stands, `standing true`.
test('a signal removes a directory nothing holds yet — 44.30', async () => {
    const site = Bun.serve({
        hostname: '127.0.0.1',
        port: 0,
        fetch: () =>
            new Response(
                new ReadableStream({
                    start(opened) {
                        opened.enqueue(': open\n\n')
                    },
                }),
                { headers: { 'content-type': 'text/event-stream' } },
            ),
    })
    const source = (name: string): string =>
        JSON.stringify(new URL(`../src/${name}.ts`, import.meta.url).href)
    const ran = await spawned([
        process.execPath,
        '-e',
        `import { bridge } from ${source('bridge')}
import { scratchDirectory } from ${source('scratchDirectory')}
const { directory } = scratchDirectory()
void bridge({ site: ${JSON.stringify(site.url.origin)}, code: 'a', agent: { name: 'claudeCode', command: 'claude' } })
while (process.listenerCount('SIGTERM') === 0) await Bun.sleep(5)
await Bun.write(Bun.stdout, directory)
process.kill(process.pid, 'SIGTERM')`,
    ])
    site.stop(true)
    const directory = ran.stdout.toString().trim()
    expect(directory).toContain('abide-bridge-')
    expect(`standing ${existsSync(directory)}`).toBe('standing false')
})

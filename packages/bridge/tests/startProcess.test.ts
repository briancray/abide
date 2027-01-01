// 44.30, 44.152, 44.153 — WHAT AN AGENT LEFT RUNNING ENDS WITH IT, run as `leavingAgent.ts` leaves it: in
// a session of its own, its parent gone. THE REVERT, of each turn here: have `startedBy` list a process's
// group alone, or `end` signal the child alone, and the command is `left running`.

import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs' // bun has no temporary directory of its own
import { tmpdir } from 'node:os' // nor the system's temporary directory

import { spawned } from '@abide/harness/gate'

import { HANG_MILLISECONDS } from '../../abide/tests/HANG_MILLISECONDS.ts'
import { processTable } from '../src/processTable.ts'
import { serveTurns } from '../src/serveTurns.ts'
import { startProcess } from '../src/startProcess.ts'

const AGENT = Bun.fileURLToPath(
    new URL('./fixtures/leavingAgent.ts', import.meta.url),
)
let directory = ''
beforeAll(() => {
    directory = mkdtempSync(`${tmpdir()}/leaving-`)
})
afterAll(() => {
    rmSync(directory, { recursive: true, force: true })
})

async function until(holds: () => boolean | Promise<boolean>): Promise<void> {
    const giveUp = Date.now() + HANG_MILLISECONDS
    while (!(await holds())) {
        if (Date.now() > giveUp) throw new Error('never came')
        await Bun.sleep(10)
    }
}

/** The pid an agent wrote to `file`, once it has. */
async function leftIn(file: string): Promise<number> {
    await until(async () => Number(await written(file)) > 0)
    return Number(await written(file))
}
const written = (file: string): Promise<string> =>
    Bun.file(file)
        .text()
        .catch(() => '')

/** Whether `pid` was left running, and ends it where it was. */
function leftRunning(pid: number): string {
    if (!processTable().isRunning(pid)) return 'ended'
    process.kill(pid, 'SIGKILL')
    return 'left running'
}

// Windows finds nothing a process started (44.152).
const posix = test.skipIf(process.platform === 'win32')

for (const [name, words, chat] of [
    ['a turn that ended', 'go', false],
    ['a turn cancelled', 'hang', false],
    [
        'a turn cancelled, its command deaf to being told',
        'hang stubborn',
        false,
    ],
    ['a chat closed', 'go', true],
] as const)
    posix(
        `${name} leaves nothing its agent started — 44.152, 44.153`,
        async () => {
            const file = `${directory}/${crypto.randomUUID()}`
            process.env.FAKE_LEFT = file
            let over = false
            const core = serveTurns({
                site: 'http://127.0.0.1:1',
                agent: () => ({ name: 'claudeCode', command: AGENT }),
                args: () => [],
                full: false,
                say: () => {},
                beforeTurn: async () => {},
                report: ({ type }) => {
                    if (type === 'end' || type === 'fail') over = true
                },
            })
            try {
                core.take({
                    type: 'turn',
                    id: 't',
                    prompt: [{ type: 'text', text: words }],
                    config: {},
                    maxTurns: 1,
                    ...(chat ? { chat: { id: 'c', key: '' } } : {}),
                })
                const pid = await leftIn(file)
                if (words !== 'go') {
                    expect(processTable().isRunning(pid)).toBe(true)
                    core.take({ type: 'cancel', turn: 't' })
                }
                await until(() => over)
                if (chat) {
                    expect(processTable().isRunning(pid)).toBe(true)
                    core.take({ type: 'close', chat: 'c' })
                    await until(() => !processTable().isRunning(pid)).catch(
                        () => {},
                    )
                }
                // A turn on an agent of its own, or cancelled, is over once all are gone or soon after.
                else if (words !== 'go')
                    await until(() => !processTable().isRunning(pid)).catch(
                        () => {},
                    )
                expect(leftRunning(pid)).toBe('ended')
            } finally {
                core.stop()
            }
        },
    )

// THE REVERT: drop `process.once('exit', endAllNow)`; the deaf command outlives the bridge.
for (const words of ['hang', 'hang stubborn'])
    posix(
        `a bridge signaled mid-turn leaves nothing its agent started, by the time it exits: ${words} — 44.30, 44.153`,
        async () => {
            const file = `${directory}/${crypto.randomUUID()}`
            const site = Bun.serve({
                hostname: '127.0.0.1',
                port: 0,
                // The bridge's stream, which pairs it and asks for one turn, and every post it makes.
                fetch: (request) =>
                    request.headers.get('accept')?.includes('event-stream') ===
                    true
                        ? new Response(
                              new ReadableStream({
                                  start(stream) {
                                      for (const frame of [
                                          { type: 'paired', token: 't' },
                                          {
                                              type: 'turn',
                                              id: 't',
                                              prompt: [
                                                  { type: 'text', text: words },
                                              ],
                                              config: {},
                                              maxTurns: 1,
                                          },
                                      ])
                                          stream.enqueue(
                                              `data: ${JSON.stringify(frame)}\n\n`,
                                          )
                                  },
                              }),
                              {
                                  headers: {
                                      'content-type': 'text/event-stream',
                                  },
                              },
                          )
                        : Response.json({}),
            })
            try {
                const ran = await spawned(
                    [
                        process.execPath,
                        '-e',
                        `import { bridge } from ${JSON.stringify(new URL('../src/bridge.ts', import.meta.url).href)}
void bridge({ site: ${JSON.stringify(site.url.origin)}, code: 'a', agent: { name: 'claudeCode', command: ${JSON.stringify(AGENT)} } })
while (!(await Bun.file(process.env.FAKE_LEFT).exists())) await Bun.sleep(5)
process.kill(process.pid, 'SIGTERM')`,
                    ],
                    {
                        env: { ...process.env, FAKE_LEFT: file },
                        deadline: HANG_MILLISECONDS,
                    },
                )
                expect(ran.exitCode).toBe(143)
                expect(leftRunning(await leftIn(file))).toBe('ended')
            } finally {
                site.stop(true)
            }
        },
    )

// An MCP server is held by its group, which outlives it: one that exits by itself takes its own with it.
// THE REVERT: drop the `child.exited.then(end)`, and `gone` never settles.
posix(
    'a process that exits by itself leaves none of its group — 44.152',
    async () => {
        const started = startProcess(
            ['sh', '-c', 'sleep 1000 >/dev/null 2>&1 & echo $!'],
            { cwd: directory, env: process.env },
        )
        const pid = Number(await new Response(started.child.stdout).text())
        await started.gone
        expect(leftRunning(pid)).toBe('ended')
    },
)

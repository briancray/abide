// 44.117-44.124 — `provider.bridge.open` over a served app, through a real `abide-bridge` paired with
// it: which turns a kept Claude Code is handed (`fixtures/assistant/fakeOpenClaude.ts`), and what ends it.

import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test'
import { mkdir, rm } from 'node:fs/promises' // bun has no directory of its own to make, nor a recursive remove

import type {
    AssistantEvent,
    AssistantMessage,
} from '#shared/AssistantEvent.ts'
import { assistantMessage } from '#shared/assistantMessage.ts'

import { serveTurns, type TurnReport } from '../../bridge/src/serveTurns.ts'
import { rpcFiles, serveApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const FAKE = Bun.fileURLToPath(
    new URL('./fixtures/assistant/fakeOpenClaude.ts', import.meta.url),
)
const BRIDGE = Bun.fileURLToPath(new URL('../../bridge/', import.meta.url))
const DIRECTORY = `${Bun.env.TMPDIR ?? '/tmp'}/abide-bridge-open-${process.pid}`
const STARTS = `${DIRECTORY}/starts`

const HANDLERS = `import { assistant, provider, request, rpc, type AssistantMessage } from '@abide/abide/server'

const HIDDEN = { publish: { mcp: false } }

export const command = rpc(() => (async (o) => { for await (const status of provider.bridge.pairing(o)) return status })(), HIDDEN)

export const whoami = rpc.POST(() => /who=(\\w+)/.exec(request().headers.get('cookie') ?? '')?.[1] ?? 'nobody', { publish: { mcp: true } })

const held = new Map<string, ReturnType<typeof provider.bridge.open>>()

export const talk = rpc.POST(({ on, messages, config, maxTurns, tools }: { on: string; messages: AssistantMessage[]; config?: { appendSystemPrompt?: string; claudeCode?: { maxBudgetUsd?: number } }; maxTurns?: number; tools?: boolean }) => {
    const chat = held.get(on) ?? provider.bridge.open(config)
    held.set(on, chat)
    return assistant(messages, chat, { tools: tools ?? true, maxTurns })
}, { ...HIDDEN })

export const dispose = rpc.POST(async ({ on }: { on: string }) => {
    await held.get(on)?.[Symbol.asyncDispose]()
    return 'done'
}, { ...HIDDEN })
`

let base = ''
let stop = (): void => {}
let environment: Record<string, string | undefined> = process.env
const bridges: Bun.Subprocess[] = []

beforeAll(async () => {
    await mkdir(DIRECTORY, { recursive: true })
    environment = {
        ...process.env,
        ABIDE_PRINCIPAL_SECRET: 'bridge-open-test-secret',
        FAKE_STARTS: STARTS,
    }
    ;({ base, stop } = await serveApp(
        {
            'index.abide': '<main>home</main>',
            ...rpcFiles('invoices/', HANDLERS),
        },
        environment,
    ))
}, 30_000)

afterEach(() => {
    for (const running of bridges.splice(0)) running.kill()
})

afterAll(async () => {
    await rm(DIRECTORY, { recursive: true, force: true })
    stop()
    removeTemporaryModules()
})

async function pair(caller: string): Promise<Bun.Subprocess> {
    const answer = await Bun.fetch(`${base}/invoices/command`, {
        headers: { cookie: `abide-caller=${caller}` },
    })
    const { command } = (await answer.json()) as { command: string }
    const running = Bun.spawn(
        [
            'bun',
            `${BRIDGE}bin/abideBridge.ts`,
            base,
            command.split(' ').at(-1) as string,
            '--claude',
            FAKE,
        ],
        { stderr: 'pipe', env: environment },
    )
    bridges.push(running)
    const reader = running.stderr.getReader()
    const said = new TextDecoder().decode((await reader.read()).value)
    reader.releaseLock()
    if (!said.startsWith('Connected')) throw new Error(said)
    return running
}

type Asked = {
    config?: {
        appendSystemPrompt?: string
        claudeCode?: { maxBudgetUsd?: number }
    }
    maxTurns?: number
    tools?: boolean
    who?: string
    signal?: AbortSignal
}

/** A conversation on the provider `on`, as a page holds one: its transcript, and what each ask answers. */
function conversation(caller: string, on = caller) {
    const messages: AssistantMessage[] = []
    return {
        messages,
        async ask(text: string, asked: Asked = {}) {
            messages.push({ role: 'user', content: text })
            const { signal, who, ...body } = asked
            const answer = await Bun.fetch(`${base}/invoices/talk`, {
                method: 'POST',
                headers: {
                    cookie: `abide-caller=${caller}${who === undefined ? '' : `; who=${who}`}`,
                    'content-type': 'application/json',
                    accept: 'application/jsonl',
                },
                body: JSON.stringify({ on, messages, ...body }),
                signal: signal ?? null,
            })
            const read = await answer.text()
            if (answer.status !== 200)
                throw new Error(`${answer.status} ${read}`)
            const events: AssistantEvent[] = []
            for (const line of read.trim().split('\n'))
                events.push(JSON.parse(line) as AssistantEvent)
            const answered = assistantMessage('assistant', events)
            messages.push(...answered)
            const words = answered
                .flatMap(({ content }) =>
                    typeof content === 'string' ? [] : content,
                )
                .map((block) => (block.type === 'text' ? block.text : ''))
                .join('')
            const found = /pid=(\d+) n=(\d+)(?: site=(.+?))? heard=([^]*)/.exec(
                words,
            )
            if (found === null) throw new Error(read)
            return {
                events,
                pid: Number(found[1]),
                taken: Number(found[2]),
                site: found[3],
                heard: found[4] as string,
            }
        },
    }
}

function gone(pid: number): boolean {
    try {
        process.kill(pid, 0)
        return false
    } catch {
        return true
    }
}

async function becomes(holds: () => boolean | Promise<boolean>) {
    for (let tries = 0; tries < 100; tries++) {
        if (await holds()) return true
        await Bun.sleep(50)
    }
    return false
}

async function dispose(caller: string, on = caller): Promise<void> {
    const answer = await Bun.fetch(`${base}/invoices/dispose`, {
        method: 'POST',
        headers: {
            cookie: `abide-caller=${caller}`,
            'content-type': 'application/json',
        },
        body: JSON.stringify({ on }),
    })
    await answer.text()
}

// THE REVERT: drop `next` from the frame, and each turn starts another process, `n=1`.
test('an open Claude Code is handed each next message alone — 44.117', async () => {
    await pair('kept')
    const chat = conversation('kept')
    const first = await chat.ask('one')
    const second = await chat.ask('two')
    const third = await chat.ask('three')
    expect([second.pid, third.pid]).toEqual([first.pid, first.pid])
    expect([second.heard, third.heard]).toEqual(['two', 'three'])
    expect(third.taken).toBe(3)
}, 30_000)

// EACH CHANGE MISSES: the turn is answered by another process, from the whole transcript. THE REVERT
// of each: leave the transcript's comparison out, and what the first process holds answers it.
test('a transcript that is not what it holds starts another — 44.118', async () => {
    await pair('edited')
    for (const edit of [
        // An edited question, an edited answer, and a turn taken out.
        (messages: AssistantMessage[]) => {
            messages[0] = { role: 'user', content: 'uno' }
        },
        (messages: AssistantMessage[]) => {
            messages[1] = { role: 'assistant', content: 'edited' }
        },
        (messages: AssistantMessage[]) => {
            messages.splice(0, 2)
        },
        // More than one message since.
        (messages: AssistantMessage[]) => {
            messages.push({ role: 'user', content: 'and this' })
        },
    ]) {
        const chat = conversation('edited', crypto.randomUUID())
        const first = await chat.ask('one')
        edit(chat.messages)
        const held = [...chat.messages]
        const second = await chat.ask('two')
        expect(second.pid).not.toBe(first.pid)
        expect(second.taken).toBe(1)
        for (const { role, content } of held)
            if (role === 'user' && typeof content === 'string')
                expect(second.heard).toContain(content)
        // And the one it started is kept in its place.
        expect((await chat.ask('three')).pid).toBe(second.pid)
        expect(await becomes(() => gone(first.pid))).toBe(true)
    }
}, 30_000)

// Neither conversation's words reach the other's answer, whichever asked last. THE REVERT: compare the
// turns' count alone, and `b two` is answered by the process holding `a one`.
test('two conversations on one are never mixed — 44.118', async () => {
    await pair('shared')
    const a = conversation('shared', 'shared')
    const b = conversation('shared', 'shared')
    await a.ask('a one')
    const b1 = await b.ask('b one')
    const a2 = await a.ask('a two')
    expect(b1.heard).not.toContain('a one')
    expect(a2.heard).toContain('a one')
    expect(a2.heard).not.toContain('b one')
    expect((await b.ask('b two')).heard).not.toContain('a ')
}, 30_000)

// THE REVERT: wait on the busy one, and the second is answered after the first, by its process.
test('a turn asked while it answers is run on another — 44.119', async () => {
    await pair('busy')
    const slow = conversation('busy', 'busy')
    const beside = conversation('busy', 'busy')
    const first = slow.ask('slow')
    await Bun.sleep(200)
    const other = await beside.ask('quick')
    const answered = await first
    expect(other.pid).not.toBe(answered.pid)
    expect((await slow.ask('next')).pid).toBe(answered.pid)
}, 30_000)

// THE REVERT of each: leave the caller's config, `maxTurns` or the tools out of the key.
test('one launched otherwise than a turn asks is not handed it — 44.120', async () => {
    await pair('launched')
    const turns = conversation('launched', 'launched-turns')
    const first = await turns.ask('one', { maxTurns: 4 })
    expect((await turns.ask('two', { maxTurns: 5 })).pid).not.toBe(first.pid)
    const tools = conversation('launched', 'launched-tools')
    const offered = await tools.ask('one', { tools: true })
    expect((await tools.ask('two', { tools: false })).pid).not.toBe(offered.pid)
}, 30_000)

// A site tool is answered as whoever asks the turn it is called in, not the one its process began with.
// THE REVERT: address the process by the turn that started it, and the second is answered 404.
test('a kept one’s site tools are answered as each turn’s asker — 44.17', async () => {
    await pair('site')
    const chat = conversation('site')
    const first = await chat.ask('site', { who: 'ada' })
    const second = await chat.ask('site', { who: 'eve' })
    expect(second.pid).toBe(first.pid)
    expect([first.site, second.site]).toEqual(['"ada"', '"eve"'])
}, 30_000)

// THE REVERT of each: call every tool settled; ignore `task_`; drop the kill of one that speaks unasked;
// leave `tasks` out of `reusable`, and `helper unfinished` is handed the next. And with `Agent` left out
// of `settles`, or no status ending a task, `helper` is not.
test('one that left something running is not handed another — 44.121', async () => {
    await pair('left')
    for (const told of [
        'call Bash background',
        'call Agent background',
        'call SomethingNew',
        'task',
        'helper unfinished',
        'stray',
    ]) {
        const chat = conversation('left', crypto.randomUUID())
        const first = await chat.ask(told)
        await Bun.sleep(100)
        const second = await chat.ask('next')
        expect([told, second.pid === first.pid]).toEqual([told, false])
        expect(await becomes(() => gone(first.pid))).toBe(true)
    }
    for (const told of [
        'call Read',
        'call Bash',
        'call Agent',
        'helper',
        'call mcp__calendar__x',
    ]) {
        const chat = conversation('left', crypto.randomUUID())
        const first = await chat.ask(told)
        expect([told, (await chat.ask('next')).pid]).toEqual([told, first.pid])
    }
}, 30_000)

// THE REVERT: report a helper's lines as the parent's, and its result reaches the page; weigh them, and
// its call in the background ends the process with the turn. Drop the `ping`, and the page hears nothing
// while the helper works; drop its bound, and it hears one for each of the helper's two lines.
test('what a helper agent says of its own work is not the turn’s — 44.124', async () => {
    await pair('helper')
    const chat = conversation('helper')
    const first = await chat.ask('helper')
    expect(JSON.stringify(first.events)).not.toContain('HELPER')
    expect(first.events.filter(({ type }) => type === 'ping')).toHaveLength(1)
    expect((await chat.ask('next')).pid).toBe(first.pid)
}, 30_000)

// THE REVERT: drop `budgeted`, and the second turn is the first's process.
test('one with a budget is run for each turn — 44.122', async () => {
    await pair('budget')
    const chat = conversation('budget')
    const config = { claudeCode: { maxBudgetUsd: 1 } }
    const first = await chat.ask('one', { config })
    expect(await becomes(() => gone(first.pid))).toBe(true)
    expect((await chat.ask('two', { config })).pid).not.toBe(first.pid)
}, 30_000)

// THE REVERT: drop `stop`'s kill, and the stopped turn's process lives on; keep `holds` through a turn
// cut short, and the next is handed to it.
test('a turn stopped or failed ends its process — 44.18, 44.121', async () => {
    await pair('stops')
    const chat = conversation('stops')
    const first = await chat.ask('one')
    const ending = new AbortController()
    const hung = chat.ask('hang', { signal: ending.signal }).catch(() => {})
    await Bun.sleep(300)
    expect(gone(first.pid)).toBe(false)
    ending.abort()
    await hung
    expect(await becomes(() => gone(first.pid))).toBe(true)
    chat.messages.pop()
    const next = await chat.ask('two')
    expect(next.heard).toContain('one')
    const failed = await chat.ask('fail').catch((thrown) => String(thrown))
    expect(failed).toContain('it failed')
    expect(await becomes(() => gone(next.pid))).toBe(true)
}, 30_000)

// Seen gone before the message is written, or only once it has been. THE REVERT: rethrow an
// `ExitedAgent`, and `doomed`'s second ask fails.
test('one gone between two turns is replaced — 44.117', async () => {
    await pair('died')
    const chat = conversation('died')
    for (const told of ['die', 'doomed']) {
        const first = await chat.ask(told)
        const second = await chat.ask('two')
        expect(second.pid).not.toBe(first.pid)
        expect(second.heard).toContain(told)
    }
}, 30_000)

// THE REVERT: drop `closeChat` from the dispose, and the process waits out its five minutes. The one at
// the turn's end is for a dispose the bridge heard before the turn it was of (the test below).
test('disposing one ends its process, once a turn it runs ends — 44.117', async () => {
    await pair('disposed')
    const idle = conversation('disposed', 'disposed-idle')
    const { pid } = await idle.ask('one')
    await dispose('disposed', 'disposed-idle')
    expect(await becomes(() => gone(pid))).toBe(true)
    const busy = conversation('disposed', 'disposed-busy')
    const answering = busy.ask('slow')
    await Bun.sleep(200)
    await dispose('disposed', 'disposed-busy')
    const answered = await answering
    expect(await becomes(() => gone(answered.pid))).toBe(true)
    await expect(busy.ask('two')).rejects.toThrow()
}, 30_000)

// THE REVERT: drop `closeAll` from `cancelAll`, and the process outlives its bridge's signal.
test('a bridge stopped by a signal ends every one it keeps — 44.30', async () => {
    const running = await pair('signal')
    const { pid } = await conversation('signal').ask('one')
    const line = (await Bun.file(STARTS).text())
        .trim()
        .split('\n')
        .map((one) => JSON.parse(one) as { pid: number; cwd: string })
        .find((one) => one.pid === pid)
    running.kill('SIGTERM')
    await running.exited
    expect(await becomes(() => gone(pid))).toBe(true)
    expect(await Bun.file(`${line?.cwd}/mcp.json`).exists()).toBe(false)
}, 30_000)

/** A bridge's core with no site at its other end, its Claude Codes idle for `idleMilliseconds`. */
function bridgeCore(idleMilliseconds: number) {
    const reports: TurnReport[] = []
    process.env.FAKE_STARTS = STARTS
    const core = serveTurns({
        site: 'http://127.0.0.1:1',
        agent: () => ({ name: 'claudeCode', command: FAKE }),
        args: () => [],
        full: false,
        report: (report) => reports.push(report),
        say: () => {},
        beforeTurn: async () => {},
        idleMilliseconds,
    })
    return {
        core,
        ask(id: string, text: string): void {
            core.take({
                type: 'turn',
                id,
                prompt: [{ type: 'text', text }],
                config: {},
                maxTurns: 1,
                chat: { id: 'c', key: '' },
            })
        },
        /** The process that answered the turn `id`, once it has ended. */
        async answered(id: string): Promise<number> {
            const ended = (): boolean =>
                reports.some(({ type, turn }) => type === 'end' && turn === id)
            expect(await becomes(ended)).toBe(true)
            const said = JSON.stringify(
                reports.filter(({ turn }) => turn === id),
            )
            return Number(/pid=(\d+)/.exec(said)?.[1])
        },
    }
}

// THE REVERT: drop the timer, and the process waits on.
test('one asked nothing for a while is ended — 44.123', async () => {
    const { core, ask, answered } = bridgeCore(200)
    try {
        ask('t', 'one')
        const pid = await answered('t')
        expect(gone(pid)).toBe(false)
        expect(await becomes(() => gone(pid))).toBe(true)
    } finally {
        core.stop()
    }
}, 30_000)

// A caller that stopped reading leaves its turn running on the bridge, and the site asks again. THE
// REVERT: drop the bridge's own busy check, and one process is asked both at once.
test('a bridge asked a turn of a chat it is answering runs it on another — 44.119', async () => {
    const { core, ask, answered } = bridgeCore(60_000)
    try {
        ask('t1', 'slow')
        ask('t2', 'quick')
        const [first, second] = [await answered('t1'), await answered('t2')]
        expect(second).not.toBe(first)
        expect(gone(second)).toBe(true)
        expect(gone(first)).toBe(false)
    } finally {
        core.stop()
    }
}, 30_000)

// THE REVERT: end only what is open as the first close lands, and the process waits on.
test('a chat closed ahead of its turn is closed again after it — 44.117', async () => {
    const { core, ask, answered } = bridgeCore(60_000)
    try {
        ask('t', 'one')
        core.take({ type: 'close', chat: 'c' })
        const pid = await answered('t')
        core.take({ type: 'close', chat: 'c' })
        expect(await becomes(() => gone(pid))).toBe(true)
    } finally {
        core.stop()
    }
}, 30_000)

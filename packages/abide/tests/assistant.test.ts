// SECTION 44 — `assistant` over a served app, with each agent abide ships: `agent.claudeApi` against a
// scripted Messages API, and `agent.bridge` through a real `abide-bridge` paired with the app, running a
// scripted Claude Code (`fixtures/assistant`). Both play the same conversation: a turn that calls
// `post_invoices_whoami`, and a turn that says what it answered.

import { afterAll, afterEach, beforeAll, expect, jest, test } from 'bun:test'
import { rm } from 'node:fs/promises' // bun has no recursive remove of its own

import { spawned } from '@abide/harness/gate'

import { type Agent, assistant, rpc } from '#server'

import bridgePackage from '../../bridge/package.json' with { type: 'json' }
import { SILENCE_MILLISECONDS } from '../../bridge/src/bridge.ts'
import { BRIDGE_PATH } from '../../bridge/src/BRIDGE_PATH.ts'
import type { Answer } from '../../bridge/src/desktop.ts'
import { HEARTBEAT_MILLISECONDS as BRIDGE_HEARTBEAT_MILLISECONDS } from '../../bridge/src/HEARTBEAT_MILLISECONDS.ts'
import { askerOf, consented } from '../../bridge/src/opened.ts'
import { PAIRING_SCHEME } from '../../bridge/src/PAIRING_SCHEME.ts'
import { type Pairing, pairingOf } from '../../bridge/src/pairingLink.ts'
import { readLines } from '../../bridge/src/readLines.ts'
import { RESUME_MILLISECONDS as BRIDGE_RESUME_MILLISECONDS } from '../../bridge/src/RESUME_MILLISECONDS.ts'
import type { BridgeConfig } from '../src/server/bridge.ts'
import { mintCode } from '../src/server/bridgeRelay.ts'
import { HEARTBEAT_MILLISECONDS } from '../src/server/HEARTBEAT_MILLISECONDS.ts'
import { RESUME_MILLISECONDS } from '../src/server/RESUME_MILLISECONDS.ts'
import { BRIDGE_ADDRESS } from '../src/shared/ADDRESSES.ts'
import type { AssistantEvent } from '../src/shared/AssistantEvent.ts'
import { assistantMessage } from '../src/shared/assistantMessage.ts'
import { BRIDGE_SCHEME } from '../src/shared/BRIDGE_SCHEME.ts'
import { resultsOf } from '../src/shared/resultsOf.ts'
import { lastLinePrinted, rpcFiles, serveApp } from './builtApp.ts'
import { CITED_EVENTS } from './fixtures/assistant/CITED_EVENTS.ts'
import { calling, said, writing } from './fixtures/assistant/runs.ts'
import { HANG_MILLISECONDS } from './HANG_MILLISECONDS.ts'
import { inMemoryApp } from './inMemoryApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const FIXTURES = Bun.fileURLToPath(
    new URL('./fixtures/assistant/', import.meta.url),
)
const FAKE_CLAUDE = `${FIXTURES}fakeClaudeCode.ts`
const BRIDGE = Bun.fileURLToPath(new URL('../../bridge/', import.meta.url))
const BRIDGE_VERSION = bridgePackage.version
const RECORD = `${Bun.env.TMPDIR ?? '/tmp'}/abide-assistant-${process.pid}.json`
const SERVER = Bun.fileURLToPath(new URL('../src/server', import.meta.url))
// The directories `scratch` made, removed once the file is done.
const SCRATCH: string[] = []
// What a visitor gave install, where they gave it nothing.
const SETTINGS_KEPT_NONE = {
    bun: 'bun',
    path: '',
    args: [],
    full: false,
    env: {},
}

const INVOICES = `import { cookies, rpc } from '@abide/abide/server'

export default rpc.POST(() => cookies().get('who') ?? 'nobody', { description: 'Who is asking.' })
`

const PICTURE = `import { rpc } from '@abide/abide/server'

export default rpc(() => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }), { description: 'A picture.' })
`

// Off the MCP surface, as the pairing handlers are, so no conversation here lists it as a tool.
const SIGN_IN = `import { principal } from '@abide/abide'
import { rpc } from '@abide/abide/server'

export default rpc.POST(({ id }: { id: string }) => principal.set({ id }), { publish: { mcp: false } })
`

const SIGN_OUT = `import { principal } from '@abide/abide'
import { rpc } from '@abide/abide/server'

export default rpc.POST(() => principal.clear(), { publish: { mcp: false } })
`

// The claims carry an `iat` of their own, which the seal's overwrites, so the code this mints is
// filed under the claims as a later request opens them rather than as they were handed.
const SIGN_IN_AND_PAIR = `import { principal } from '@abide/abide'
import { agent, rpc } from '@abide/abide/server'

export default rpc.POST(async ({ id }: { id: string }) => {
    await principal.set({ id, iat: 1 })
    return (async (o) => { for await (const status of agent.bridge.pairing(o)) return status })()
}, { publish: { mcp: false } })
`

const ASK = `import { assistant, type AssistantMessage, type BridgeConfig, type Agent, agent, rpc } from '@abide/abide/server'

const HIDDEN = { publish: { mcp: false } }

// An agent an app wrote: one run calling the app's tool, a tool of its own, the app's tool again to be
// refused, and a handler that answers no value — each named as the Toolbox lists it (44.50) — and
// what each answered.
const call = (index: number, id: string, name: string) => ({ type: 'content_block_start' as const, index, content_block: { type: 'tool_use' as const, id, name, input: {} } })
const words = (text: string) => [{ type: 'text' as const, text }]
const own: Agent = {
    async *run(_messages, tools) {
        yield { type: 'message_start', message: { id: 'msg_own', type: 'message', role: 'assistant', model: 'own', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } } }
        yield call(0, 'a', 'post_invoices_whoami')
        yield call(1, 'b', 'web_search')
        yield call(2, 'c', 'post_invoices_whoami')
        yield call(3, 'd', 'get_pictures_drawn')
        yield { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { input_tokens: 0, output_tokens: 0 } }
        yield { type: 'message_stop' }
        const answer = await tools.call('post_invoices_whoami', {})
        const [piece] = answer.content
        yield { type: 'tool_result', tool_use_id: 'a', content: words(piece?.type === 'text' ? piece.text : ''), is_error: answer.isError }
        yield { type: 'tool_result', tool_use_id: 'b', content: words('{"hits":[]}'), is_error: false }
        yield { type: 'tool_result', tool_use_id: 'c', content: words('"refused"'), is_error: true }
        yield { type: 'tool_result', tool_use_id: 'd', content: words('[1]'), is_error: false }
    },
}

export const bridge = rpc(() => agent.bridge.pairing(), { ...HIDDEN, timeout: Infinity })

export const command = rpc(() => (async (o) => { for await (const status of agent.bridge.pairing(o)) return status })(), HIDDEN)

export const granting = rpc(() => (async (o) => { for await (const status of agent.bridge.pairing(o)) return status })({ tools: ['WebSearch', 'WebFetch'] }), HIDDEN)
export const noting = rpc(() => (async (o) => { for await (const status of agent.bridge.pairing(o)) return status })({ note: 'one\\ntwo ' + 'a'.repeat(300) }), HIDDEN)
export const pinned = rpc(() => (async (o) => { for await (const status of agent.bridge.pairing(o)) return status })({ agent: 'codex' }), HIDDEN)
export const askingFull = rpc(() => (async (o) => { for await (const status of agent.bridge.pairing(o)) return status })({ full: true, note: 'So it can build what you ask for.' }), HIDDEN)

export const asking = rpc(() => agent.bridge.pairing({ tools: ['WebSearch', 'mcp__calendar__meetings'] }), { ...HIDDEN, timeout: Infinity })

export const permit = rpc.POST(({ id, allow, answers }: { id: string; allow: boolean; answers?: Record<string, string> }) => agent.bridge.permit(id, allow, { answers }), { ...HIDDEN })

// Its transcript unchecked by any schema of its own, so what reaches \`assistant\` is what was sent.
export const askLoose = rpc.POST(
    async function* ({ messages }: { messages: unknown[] }) {
        yield* assistant(
            messages as AssistantMessage[],
            agent.claudeApi({ apiKey: 'key', baseURL: process.env.FAKE_API, model: 'claude-opus-5', max_tokens: 1000 }),
        )
    },
    { ...HIDDEN },
)

export const ask = rpc.POST(
    async function* ({ messages, via, maxTurns, config }: { messages: AssistantMessage[]; via: 'api' | 'code' | 'own'; maxTurns?: number; config?: Record<string, unknown> }) {
        yield* assistant(
            messages,
            via === 'own'
                ? own
                : via === 'api'
                ? agent.claudeApi({ apiKey: 'key', baseURL: process.env.FAKE_API, model: 'claude-opus-5', max_tokens: 1000 })
                // Loose, so an option no site may set reaches the bridge to be refused there.
                : agent.bridge((config ?? { claudeCode: { model: 'sonnet' }, appendSystemPrompt: 'Be brief.' }) as BridgeConfig),
            { tools: true, maxTurns },
        )
    },
    { ...HIDDEN },
)
`

// The handler `post_invoices_whoami` calls, as its `Rpc` reads it (44.48).
const WHOAMI = rpc.POST((): string => '')
WHOAMI.address = '/invoices/whoami'

let app = ''
let base = ''
let stop = (): void => {}
let api: Bun.Subprocess | undefined
const bridges: Bun.Subprocess[] = []
// What every child here runs under — the app, the bridges, a host — set in this file alone: a flag
// left on `process.env` reaches every app the worker serves after this file.
let environment: Record<string, string | undefined> = process.env

beforeAll(async () => {
    api = Bun.spawn(['bun', `${FIXTURES}fakeMessagesApi.ts`], {
        stdout: 'pipe',
    })
    let printed = ''
    for await (const chunk of api.stdout as ReadableStream<Uint8Array>) {
        printed += new TextDecoder().decode(chunk)
        if (printed.includes('\n')) break
    }
    environment = {
        ...process.env,
        FAKE_API: printed.trim().replace(/\/$/, ''),
        FAKE_RECORD: RECORD,
        ABIDE_PRINCIPAL_SECRET: 'assistant-test-secret',
    }
    ;({ app, base, stop } = await serveApp(
        {
            'index.abide': '<main>home</main>',
            'invoices/whoami.rpc.ts': INVOICES,
            'pictures/drawn.rpc.ts': PICTURE,
            'account/signIn.rpc.ts': SIGN_IN,
            'account/signInAndPair.rpc.ts': SIGN_IN_AND_PAIR,
            'account/signOut.rpc.ts': SIGN_OUT,
            // 16.2 — three rpc files at the root, each re-exporting the module's binding.
            ...rpcFiles('', ASK),
        },
        environment,
    ))
})

afterEach(() => {
    for (const running of bridges.splice(0)) running.kill()
})

afterAll(async () => {
    for (const directory of SCRATCH)
        await rm(directory, { recursive: true, force: true })
    stop()
    api?.kill()
    removeTemporaryModules()
    await Bun.file(RECORD)
        .delete()
        .catch(() => {})
})

// The principal cookie each browser carries, where a test signed one in (`signIn`).
const SIGNED_IN = new Map<string, string>()

/** The headers a page in the browser `caller` sends, as `ada` and as whoever `SIGNED_IN` holds. */
function asPage(caller: string): Record<string, string> {
    const sealed = SIGNED_IN.get(caller)
    return {
        cookie: `who=ada; abide-caller=${caller}${sealed === undefined ? '' : `; ${sealed}`}`,
    }
}

/** Signs `id` in at the browser `caller`, as its page would. */
async function signIn(caller: string, id: string): Promise<void> {
    const answer = await Bun.fetch(`${base}/account/signIn`, {
        method: 'POST',
        headers: { ...asPage(caller), 'content-type': 'application/json' },
        body: JSON.stringify({ id }),
    })
    const [sealed] = answer.headers.getSetCookie()
    await answer.text()
    if (sealed === undefined)
        throw new Error(`signIn answered ${answer.status}`)
    SIGNED_IN.set(caller, sealed.split(';')[0] as string)
}

async function pairingCode(caller: string): Promise<string> {
    const answer = await Bun.fetch(`${base}/command`, {
        headers: asPage(caller),
    })
    const { command } = (await answer.json()) as { command: string }
    return command.split(' ').at(-1) as string
}

/**
 * A bridge paired with `caller`, run with `claudeArgs` after its `--`, once it has said it connected —
 * with what it says after that.
 */
async function pairBridge(
    caller: string,
    code?: string,
    claudeArgs: string[] = [],
    env: Record<string, string> = {},
    bridgeArgs: string[] = [],
): Promise<{
    running: Bun.Subprocess
    said: string
    saysNext: () => Promise<string>
}> {
    const running = Bun.spawn(
        [
            'bun',
            `${BRIDGE}bin/abideBridge.ts`,
            base,
            code ?? (await pairingCode(caller)),
            '--claude',
            FAKE_CLAUDE,
            ...bridgeArgs,
            ...(claudeArgs.length === 0 ? [] : ['--', ...claudeArgs]),
        ],
        { stderr: 'pipe', env: { ...environment, ...env } },
    )
    bridges.push(running)
    const reader = (running.stderr as ReadableStream<Uint8Array>).getReader()
    const saysNext = async (): Promise<string> => {
        const { value } = await reader.read()
        return new TextDecoder().decode(value)
    }
    const said = await saysNext()
    if (!said.includes(' connected.'))
        throw new Error(`the bridge did not connect: ${said}`)
    return { running, said, saysNext }
}

function ask(
    caller: string,
    via: 'api' | 'code' | 'own',
    content: string,
    maxTurns?: number,
    config?: BridgeConfig,
): Promise<Response> {
    return Bun.fetch(`${base}/ask`, {
        method: 'POST',
        headers: {
            ...asPage(caller),
            'content-type': 'application/json',
            accept: 'application/jsonl',
        },
        body: JSON.stringify({
            via,
            maxTurns,
            config,
            messages: [
                { role: 'user', content: 'earlier question' },
                { role: 'assistant', content: 'earlier answer' },
                { role: 'user', content },
            ],
        }),
    })
}

/** A `BridgeStatus`, as the stream carries it. */
type Status = {
    paired: boolean
    missing: string[]
    command: string
    link: string
}

/** The browser `caller`'s bridge status stream, one `BridgeStatus` a step, from the handler at `address`. */
async function statusOf(
    caller: string,
    address = 'bridge',
): Promise<AsyncGenerator<Status>> {
    const answer = await Bun.fetch(`${base}/${address}`, {
        headers: { ...asPage(caller), accept: 'application/jsonl' },
    })
    return (async function* () {
        let buffered = ''
        for await (const chunk of answer.body as ReadableStream<Uint8Array>) {
            buffered += new TextDecoder().decode(chunk)
            let newline = buffered.indexOf('\n')
            while (newline !== -1) {
                yield JSON.parse(buffered.slice(0, newline)) as Status
                buffered = buffered.slice(newline + 1)
                newline = buffered.indexOf('\n')
            }
        }
    })()
}

/** The next status `lines` yields, or a throw where none ever comes. */
async function nextStatus(lines: AsyncGenerator<Status>): Promise<Status> {
    const next = await Promise.race([
        lines.next(),
        Bun.sleep(HANG_MILLISECONDS).then(() => {
            throw new Error('the status stream said nothing more')
        }),
    ])
    return next.value as Status
}

async function events(answer: Response): Promise<unknown[]> {
    const text = await answer.text()
    if (answer.status !== 200) throw new Error(`${answer.status}: ${text}`)
    const found: unknown[] = []
    for (const line of text.split('\n'))
        if (line !== '') found.push(JSON.parse(line))
    return found
}

// 44.19, 36.6 — THE RELAY OPENS WITH THE FIRST PAIRING COMMAND, so it runs first: every test after it
// mints one. THE REVERT: drop the `minted` check from `answerBridge`, and the first ask is the 403
// a stale code gets rather than 404.
test('the relay answers 404 until the app mints a pairing code — 44.19, 36.6', async () => {
    const before = await Bun.fetch(`${base}/__abide/bridge?code=none`)
    expect(before.status).toBe(404)
    await before.text()
    await pairingCode('relay')
    const after = await Bun.fetch(`${base}/__abide/bridge?code=none`)
    expect(after.status).toBe(403)
    await after.text()
})

// 44.2, 44.7, 44.17 — ONE CONVERSATION, ONE EVENT SEQUENCE, WHICHEVER AGENT PLAYED IT: each run as
// the Messages API streamed it, event for event, and what the call answered between them — the tool
// called as the person asking: `whoami` reads the cookie on the ASK request, which for Claude Code is a
// request the bridge never sees. THE REVERTS: carry no headers (`CARRIED_HEADERS = []`), and both read
// `"nobody"`; send the API run's blocks back without the thinking block's signature, and the fake API
// refuses the second run 400; answer the bridge's `tools/call` with no result, and Claude Code's
// sequence loses its `"ada"`.
test('both agents play one conversation as one event sequence, tools called as the asker — 44.2, 44.7, 44.17', async () => {
    const expected = [
        ...calling('post_invoices_whoami'),
        {
            type: 'tool_result',
            tool_use_id: 'toolu_1',
            content: [{ type: 'text', text: '"ada"' }],
            is_error: false,
            value: 'ada',
        },
        ...said('saw "ada"', 2, 3),
    ]
    expect(await events(await ask('one', 'api', 'who am I?'))).toEqual(expected)
    await pairBridge('one')
    expect(await events(await ask('one', 'code', 'who am I?'))).toEqual(
        expected,
    )
})

// 44.2, 44.11 — CLAUDE CODE'S ANSWER IS THE API'S EVENTS, through the bridge: its partial messages
// forwarded as they came, the usage of each run — cache counts and all — and a cited run's citation
// with them. THE REVERT: report each `stream_event` from the bridge's `claudeTurn` as only its type
// and its index, and the run's usage and the cited run's citation never reach the page.
test('Claude Code’s answer is the API’s own events, usage and citations with them, through the bridge — 44.2, 44.11', async () => {
    await pairBridge('one')
    expect(await events(await ask('one', 'code', 'cite it'))).toEqual(
        CITED_EVENTS,
    )
})

// 44.35 — AN IMAGE A TOOL ANSWERS IS SHOWN THE MODEL AS ONE: the call's `tool_result` carries it as an
// image block, base64 with its type, which the scripted API answers back, and the event carries the
// same blocks the model was handed. THE REVERT: drop the image arm of `toolBlocksOf`, and the model is
// handed nothing — `saw ` where the image's block is due.
test('agent.claudeApi shows a tool answered image to the model as one — 44.35', async () => {
    const image = {
        type: 'image',
        source: { type: 'base64', media_type: 'image/png', data: 'iVBORw==' },
    }
    const seen = await events(await ask('one', 'api', 'show me'))
    expect(seen).toContainEqual({
        type: 'tool_result',
        tool_use_id: 'toolu_1',
        content: [image],
        is_error: false,
        value: undefined,
    })
    expect(seen).toContainEqual({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text: `saw ${JSON.stringify(image)}` },
    })
})

// 44.49, 44.50, 44.51 — AN ANSWER CARRIES THE VALUE IT SPELLS, read off the app's own surface whichever
// agent ran it — here one the app wrote — and `resultsOf` finds the handler's calls by the tool name
// its surface lists it under. A tool that is not the app's, a failed call, and one to a handler
// answering no value (a picture, 19.21) carry no value, whatever their words spell. THE REVERTS: read
// every answer's words as JSON in `read`, and `web_search`'s value is `{ hits: [] }` and the picture's
// `[1]`; name a call's handler by its address alone in `resultsOf`, and it finds neither — `[]` where
// `["ada"]` is due.
test('an answer carries its value, and resultsOf finds a handler’s calls by its tool, whoever ran it — 44.49, 44.50, 44.51', async () => {
    const seen = (await events(
        await ask('one', 'own', 'who am I?'),
    )) as AssistantEvent[]
    const values: Record<string, unknown> = {}
    for (const event of seen)
        if (event.type === 'tool_result')
            values[event.tool_use_id] = event.value
    expect(values).toEqual({
        a: 'ada',
        b: undefined,
        c: undefined,
        d: undefined,
    })
    expect(
        resultsOf(assistantMessage('assistant', seen), WHOAMI),
    ).toStrictEqual(['ada'])
})

// 44.51 — ANY HANDLER IS ONE `resultsOf` TAKES, whatever it is called with: it reads the handler's
// tool (20.23), and its value's type off the call. Types only: `setHome` takes args, and the
// value read back is a `string`. THE REVERT: type the parameter `Rpc<Value, never, unknown, unknown>`
// — an `Rpc` is contravariant in its `Args`, and `setHome` is refused.
test('a handler that takes args is one resultsOf reads — 44.51', () => {
    const setHome = rpc.POST(({ home }: { home: string }) => home)
    setHome.address = '/homes/setHome'
    const homes: string[] = resultsOf(
        [
            {
                role: 'assistant',
                content: [
                    {
                        type: 'tool_use',
                        id: 'a',
                        name: 'post_homes_setHome',
                        input: { home: 'north' },
                    },
                ],
            },
            {
                role: 'user',
                content: [
                    {
                        type: 'tool_result',
                        tool_use_id: 'a',
                        content: [{ type: 'text', text: '"north"' }],
                        is_error: false,
                    },
                ],
            },
        ],
        setHome,
    )
    expect(homes).toEqual(['north'])
})

// 44.9, 44.105 — THE LAST RUN'S TOOL CALL IS NEVER RUN. With one turn allowed, the model's call to
// `post_invoices_whoami` streams, but no `tool_result` follows: the run that stopped for it is the
// answer's last, and what the answer amounts to leaves the unanswered call out. THE REVERT: drop
// `turn >= maxTurns` in `agent.claudeApi`, and the call runs and a second run answers `saw "ada"`.
test('a conversation out of turns ends without running the pending call — 44.9, 44.105', async () => {
    const seen = (await events(
        await ask('one', 'api', 'who am I?', 1),
    )) as AssistantEvent[]
    expect(seen as unknown[]).toEqual(calling('post_invoices_whoami'))
    expect(assistantMessage('assistant', seen)).toEqual([
        {
            role: 'assistant',
            content: [
                { type: 'thinking', thinking: '', signature: 'SIGNED' },
                { type: 'text', text: 'checking' },
            ],
        },
    ])
})

/** The events `answer` yields until one starts a tool call, or until the wait is a hang. */
async function eventsUntilTool(answer: Response): Promise<unknown[]> {
    const lines = readLines(answer.body as ReadableStream<Uint8Array>)
    const deadline = Bun.sleep(HANG_MILLISECONDS).then(() => undefined)
    const found: AssistantEvent[] = []
    for (;;) {
        const last = found.at(-1)
        if (
            last?.type === 'content_block_start' &&
            last.content_block.type === 'tool_use'
        )
            break
        const read = await Promise.race([lines.next(), deadline])
        if (read === undefined || read.done) break
        if (read.value !== '') found.push(JSON.parse(read.value))
    }
    await lines.return(undefined)
    return found
}

// 44.28 — A CALL IS SEEN AS THE MODEL STARTS WRITING IT: each event is yielded as it arrives. Both
// models start `post_invoices_whoami` and never finish writing it, so its start is all a page can have
// seen. THE REVERT: hold `agent.claudeApi`'s events until their run stops, and it yields nothing for
// two seconds.
test('a tool call is seen before its input is written — 44.28', async () => {
    const started = writing('post_invoices_whoami').slice(0, 2)
    expect(await eventsUntilTool(await ask('one', 'api', 'writing'))).toEqual(
        started,
    )
    await pairBridge('one')
    expect(await eventsUntilTool(await ask('one', 'code', 'writing'))).toEqual(
        started,
    )
})

// 44.20 — THE PAGE SEES THE PAIRING LAND. The status stream says not ready, with the command, and then
// ready once a bridge connects with that command's code. THE REVERT: drop `wakeWatchers` from `pair`;
// the stream never says ready and this times out.
test('the bridge status turns ready the moment the bridge connects — 44.20', async () => {
    const lines = await statusOf('two')
    const first = (await lines.next()).value as {
        paired: boolean
        command: string
    }
    expect(first.paired).toBe(false)
    expect(first.command).toStartWith(
        `bunx @abide/bridge@${BRIDGE_VERSION} ${base} `,
    )
    await pairBridge('two', first.command.split(' ').at(-1))
    expect((await lines.next()).value).toMatchObject({ paired: true })
    await lines.return(undefined)
})

// 44.13, 44.14 — a page with no bridge paired is told so, and a code pairs once.
test('nothing paired refuses 409, and a pairing code pairs only once — 44.13, 44.14', async () => {
    const unpaired = await ask('three', 'code', 'who am I?')
    expect(unpaired.status).toBe(409)
    await unpaired.text()
    const code = await pairingCode('three')
    await pairBridge('three', code)
    const again = await spawned(
        [
            'bun',
            `${BRIDGE}bin/abideBridge.ts`,
            base,
            code,
            '--claude',
            FAKE_CLAUDE,
        ],
        { env: environment },
    )
    expect(again.exitCode).toBe(1)
    expect(again.stderr).toContain('403')
})

// 44.33 — A PAIRING IS TO WHOEVER WAS SIGNED IN WHERE ITS CODE WAS MINTED. Ada pairs her Claude Code
// through a status stream that stays open while Bo signs in over her at the same browser, with no
// sign-out to rotate its caller (26.9). The open stream turns to Bo's own command, Bo's ask is refused
// as unpaired rather than run on Ada's machine, and Bo pairing his own leaves Ada's standing.
//
// THE REVERTS: have `pairingKey` file by `caller` alone; Ada's bridge is Bo's too, the open stream
// stays paired through his sign-in, and `nextStatus` throws. Drop `signInChanged` from `principal.set`;
// the stream goes on watching Ada's pairing, and `nextStatus` throws the same.
test('a pairing answers only the sign-in that minted its code, and an open status follows a sign-in — 44.33, 44.34', async () => {
    const done = (answer: Response) =>
        events(answer).then((found) => found.at(-1))
    await signIn('switch', 'ada')
    const adas = SIGNED_IN.get('switch') as string
    const lines = await statusOf('switch')
    const unpaired = await nextStatus(lines)
    await pairBridge('switch', unpaired.command?.split(' ').at(-1))
    expect(await nextStatus(lines)).toMatchObject({ paired: true })
    expect(await done(await ask('switch', 'code', 'who am I?'))).toMatchObject({
        type: 'message_stop',
    })

    await signIn('switch', 'bo')
    const turned = await nextStatus(lines)
    expect(turned.paired).toBe(false)
    expect(turned.command).not.toBe(unpaired.command)
    const bos = await ask('switch', 'code', 'who am I?')
    expect(`${bos.status} ${await bos.text()}`).toStartWith('409')

    await pairBridge('switch', turned.command?.split(' ').at(-1))
    expect(await nextStatus(lines)).toMatchObject({ paired: true })
    await lines.return(undefined)
    expect(await done(await ask('switch', 'code', 'who am I?'))).toMatchObject({
        type: 'message_stop',
    })
    SIGNED_IN.set('switch', adas)
    expect(await done(await ask('switch', 'code', 'who am I?'))).toMatchObject({
        type: 'message_stop',
    })
})

// 44.34, 26.9 — A SIGN-OUT ROTATES THE BROWSER'S CALLER, and an open status stream follows it there:
// the command it turns to pairs the browser the page is now, signed out. THE REVERT: drop
// `signInChanged` from `principal.clear`; the stream goes on watching Dee's pairing and `nextStatus`
// throws.
test('an open status follows a sign-out to the caller it rotates to — 44.34, 26.9', async () => {
    await signIn('leaving', 'dee')
    const lines = await statusOf('leaving')
    await pairBridge(
        'leaving',
        (await nextStatus(lines)).command?.split(' ').at(-1),
    )
    expect(await nextStatus(lines)).toMatchObject({ paired: true })
    const out = await Bun.fetch(`${base}/account/signOut`, {
        method: 'POST',
        headers: asPage('leaving'),
    })
    await out.text()
    const rotated = /abide-caller=([^;]+)/.exec(
        out.headers.getSetCookie().join('\n'),
    )?.[1] as string
    SIGNED_IN.delete('leaving')
    const turned = await nextStatus(lines)
    expect(turned.paired).toBe(false)
    await pairBridge(rotated, turned.command?.split(' ').at(-1))
    expect(await nextStatus(lines)).toMatchObject({ paired: true })
    await lines.return(undefined)
    expect(
        (await events(await ask(rotated, 'code', 'who am I?'))).at(-1),
    ).toMatchObject({ type: 'message_stop' })
})

// 44.33 — A CODE MINTED IN THE REQUEST THAT SIGNS IN is filed under the claims a later request opens
// from the cookie: `iat` and `exp` are the seal's, not the claims'. THE REVERT: store the claims
// `principal.set` was handed as they came (`asSealed` returning its argument); the ask is refused 409.
test('a code minted where the sign-in is made pairs the sign-in its cookie carries — 44.33', async () => {
    const answer = await Bun.fetch(`${base}/account/signInAndPair`, {
        method: 'POST',
        headers: { ...asPage('minted'), 'content-type': 'application/json' },
        body: JSON.stringify({ id: 'cy' }),
    })
    const [sealed] = answer.headers.getSetCookie()
    const { command } = (await answer.json()) as { command: string }
    SIGNED_IN.set('minted', (sealed as string).split(';')[0] as string)
    await pairBridge('minted', command.split(' ').at(-1))
    const asked = await events(await ask('minted', 'code', 'who am I?'))
    expect(asked.at(-1)).toMatchObject({ type: 'message_stop' })
})

// 44.5, 44.15, 44.16, 44.81 — CLAUDE CODE RUNS ALONE on the visitor's machine where they gave it nothing:
// its own tools off, no settings read, only the bridge's MCP servers, in a directory of its own that is
// gone once the run is, in auto mode with its prompts asked of the bridge's own server, and with what
// the site may set; the transcript reaches it as ONE message. THE REVERTS: send the last turn alone,
// and the prompt holds no `earlier answer`; drop the `rm`, and the config outlives the run.
test('Claude Code runs alone, over the whole transcript as one message — 44.5, 44.15, 44.16, 44.81', async () => {
    await pairBridge('four')
    await events(await ask('four', 'code', 'who am I?'))
    const record = (await Bun.file(RECORD).json()) as {
        args: string[]
        prompt: unknown[]
        configPath: string
        config: { mcpServers: { app: { url: string } } }
    }
    expect(record.prompt).toEqual([
        {
            type: 'text',
            text: '<conversation>\n<user>\nearlier question\n</user>\n<assistant>\nearlier answer\n</assistant>\n</conversation>\n\nwho am I?',
        },
    ])
    const after = (flag: string): string | undefined =>
        record.args[record.args.indexOf(flag) + 1]
    expect(after('--tools')).toBe('')
    expect(after('--setting-sources')).toBe('')
    expect(record.args).toContain('--strict-mcp-config')
    expect(after('--model')).toBe('sonnet')
    expect(after('--append-system-prompt')).toBe('Be brief.')
    expect(after('--permission-mode')).toBe('auto')
    expect(after('--permission-prompt-tool')).toBe('mcp__abide_bridge__ask')
    expect(Object.keys(record.config.mcpServers).sort()).toEqual([
        'abide_bridge',
        'app',
    ])
    expect(record.config.mcpServers.app.url).toStartWith('http://127.0.0.1:')
    expect(await Bun.file(record.configPath).exists()).toBe(false)
})

// 44.15, 44.29 — THE SITE ASKS, THE VISITOR GRANTS: a built-in tool is the turn's only where both named
// it, left to auto mode to approve rather than approved as granted, and the bridge says once what it
// was asked for and not given; an option the visitor set outranks the site's. THE REVERTS: lay the
// site's `tools` on unfiltered, and `--tools` reads `WebSearch,WebFetch`; lay the visitor's options
// before the site's, and the last `--model` is `sonnet`; approve what was granted, and `WebSearch`
// follows `mcp__app`.
test('a built-in tool runs only where the site asked and the visitor granted — 44.15, 44.29', async () => {
    const { saysNext } = await pairBridge('six', undefined, [
        '--tools',
        'WebSearch',
        '--model',
        'opus',
    ])
    const config = {
        claudeCode: { model: 'sonnet' },
        tools: ['WebSearch', 'WebFetch'],
    }
    await events(await ask('six', 'code', 'who am I?', undefined, config))
    const { args } = (await Bun.file(RECORD).json()) as { args: string[] }
    expect(args[args.indexOf('--tools') + 1]).toBe('WebSearch')
    const allowed = args.indexOf('--allowedTools')
    expect(args.slice(allowed + 1, allowed + 3)).toEqual([
        'mcp__app',
        '--tools',
    ])
    expect(args[args.lastIndexOf('--model') + 1]).toBe('opus')
    expect(await saysNext()).toContain('asked for WebFetch')
    await events(await ask('six', 'code', 'who am I?', undefined, config))
    const second = saysNext()
    expect(
        await Promise.race([second, Bun.sleep(200).then(() => 'nothing')]),
    ).toBe('nothing')
})

// 44.32 — A SITE CAN WRITE THE GRANT INTO ITS COMMAND: the visitor running that command as shown gives the
// turn the tools, and a command minted without them grants nothing. THE REVERT: drop the `--` the
// command writes, and the bridge reads `--tools` as empty.
test('a pairing command minted with tools grants them to the bridge it starts — 44.32', async () => {
    const plain = await Bun.fetch(`${base}/command`, {
        headers: asPage('eight'),
    })
    expect(((await plain.json()) as { command: string }).command).not.toContain(
        ' -- ',
    )
    const answer = await Bun.fetch(`${base}/granting`, {
        headers: asPage('eight'),
    })
    const { command } = (await answer.json()) as { command: string }
    const [pairing = '', claudeArgs = ''] = command.split(' -- ')
    expect(claudeArgs).toBe('--tools WebSearch,WebFetch')
    await pairBridge('eight', pairing.split(' ').at(-1), claudeArgs.split(' '))
    await events(
        await ask('eight', 'code', 'who am I?', undefined, {
            tools: ['WebSearch', 'WebFetch'],
        }),
    )
    const { args } = (await Bun.file(RECORD).json()) as { args: string[] }
    expect(args[args.indexOf('--tools') + 1]).toBe('WebSearch,WebFetch')
})

// 44.40, 44.41 — THE LINK IS THE COMMAND'S PAIRING: the bridge reads from it the site, code, release and
// tools the command beside it carries, and its code pairs. THE REVERT: mint the link a code of its
// own, and its code is no pairing this page's command stands for.
test('a pairing link carries what its command does, and its code pairs — 44.40, 44.41, 44.56', async () => {
    const answer = await Bun.fetch(`${base}/granting`, {
        headers: asPage('nine'),
    })
    const { command, link, install } = (await answer.json()) as {
        command: string
        link: string
        install: string
    }
    const [pairing = '', claudeArgs = ''] = command.split(' -- ')
    const [runner, release, site, code] = pairing.split(' ')
    // 44.56 — the app the link opens, installed at the release the command runs.
    expect(install).toBe(`${runner} ${release} install`)
    const read = pairingOf(link)
    expect(read).toEqual({
        site: site as string,
        code: code as string,
        version: BRIDGE_VERSION,
        tools: claudeArgs.split(' ')[1]?.split(',') ?? [],
        full: false,
        choose: false,
        agents: true,
        agent: undefined,
    })
    await pairBridge('nine', read?.code)
    const lines = await statusOf('nine')
    expect((await lines.next()).value).toMatchObject({ paired: true })
    await lines.return(undefined)
})

// 44.134, 44.138 — THE PAGE KNOWS WHICH AGENT IT HAS, and whether its link can ask for another. THE REVERT:
// drop `changes` from the bridge's dial, and a link's own bridge reads as one that cannot.
test('a status names the agent paired, and whether a link can change it — 44.134, 44.138', async () => {
    for (const [caller, flags, canChange] of [
        ['typed', [], false],
        ['linked', ['--from-link'], true],
    ] as const) {
        await pairBridge(caller, undefined, [], {}, [...flags])
        const lines = await statusOf(caller)
        expect((await lines.next()).value).toMatchObject({
            paired: true,
            agent: 'claudeCode',
            canChange,
        })
        await lines.return(undefined)
    }
})

// 44.139 — A SITE NAMING ONE AGENT PAIRS THAT ONE ALONE: its command and its link name it, and a bridge
// running another is refused with the flag that pairs, its code left unspent. THE REVERT: drop the check
// in `pair`, and Claude Code pairs with a site that named Codex.
test('a pairing naming one agent refuses a bridge running another — 44.139', async () => {
    const answer = await Bun.fetch(`${base}/pinned`, {
        headers: asPage('pinned'),
    })
    const { command, link } = (await answer.json()) as {
        command: string
        link: string
    }
    expect(command.split(' ').slice(4)).toEqual(['--agent', 'codex'])
    const code = pairingOf(link)?.code
    expect(pairingOf(link)?.agent).toBe('codex')
    const refused = await pairBridge('pinned', code).then(
        () => '',
        (thrown: Error) => thrown.message,
    )
    expect(refused).toContain(
        'This site pairs with Codex alone, and this bridge runs Claude Code. Run it with --agent codex.',
    )
    expect(
        (await askerOf({ site: base, code: code ?? '' })).holder,
    ).toBeDefined()
})

// 44.85, 44.40 — A SITE ASKS FOR FULL ACCESS in its command, as the visitor's own `--full` ahead of any
// `--`, and in its link. THE REVERT: drop the `--full` `commandFor` writes, and the command reads as
// one granting nothing.
test('a pairing minted with full asks for it in its command and its link — 44.40, 44.85', async () => {
    const [full, plain] = await Promise.all(
        ['askingFull', 'command'].map(async (route) => {
            const answer = await Bun.fetch(`${base}/${route}`, {
                headers: asPage('nine'),
            })
            return (await answer.json()) as { command: string; link: string }
        }),
    )
    expect(full?.command.split(' ').slice(4)).toEqual(['--full'])
    expect(pairingOf(full?.link ?? '')?.full).toBe(true)
    expect(plain?.command).not.toContain('--full')
    expect(pairingOf(plain?.link ?? '')?.full).toBe(false)
})

// 44.91 — THE APP'S NOTE TRAVELS WITH ITS CODE, never in the link, and reaches the question as one line:
// a control character a space, and anything past 200 characters cut. THE REVERT: drop the note from
// `holderAnswer`, and the bridge reads none.
test('a code carries the note it was minted with to the question — 44.91', async () => {
    const answer = await Bun.fetch(`${base}/askingFull`, {
        headers: asPage('noted'),
    })
    const { link } = (await answer.json()) as { link: string }
    expect(link).not.toContain('note')
    const code = pairingOf(link)?.code ?? ''
    expect((await askerOf({ site: base, code })).note).toBe(
        'So it can build what you ask for.',
    )
    const codeAt = async (route: string): Promise<string> => {
        const minted = await Bun.fetch(`${base}/${route}`, {
            headers: asPage('noted'),
        })
        return pairingOf(((await minted.json()) as { link: string }).link)
            ?.code as string
    }
    const read =
        (await askerOf({ site: base, code: await codeAt('noting') })).note ?? ''
    expect(read.startsWith('one two a')).toBe(true)
    expect(read.length).toBe(200)
    expect(read.endsWith('…')).toBe(true)
    expect(
        (await askerOf({ site: base, code: await codeAt('command') })).note,
    ).toBeUndefined()
})

// 44.16 — AN OPTION THAT REACHES THE VISITOR'S MACHINE IS NOT THE SITE'S TO SET: the turn fails naming
// it, before Claude Code runs. THE REVERT: lay every option on as its flag, and the fake runs with
// `--add-dir /`.
test('a site setting an option it may not fails the turn — 44.16', async () => {
    await pairBridge('seven')
    await Bun.file(RECORD)
        .delete()
        .catch(() => {})
    const answer = await ask('seven', 'code', 'who am I?', undefined, {
        addDir: ['/'],
    } as BridgeConfig)
    expect(await answer.text()).toContain('takes no `addDir` from a site')
    expect(await Bun.file(RECORD).exists()).toBe(false)
})

// 44.18 — A CALLER WHO HANGS UP ENDS THE RUN on the visitor's machine: the page's answer canceled once
// the first event is in. THE REVERT: drop the `cancel` frame `agent.bridge` sends on abort; the fake
// waits forever and its pid still answers a signal 0.
test('a caller hanging up kills the Claude Code run — 44.18', async () => {
    await pairBridge('five')
    const answer = await ask('five', 'code', 'hang')
    const reader = (answer.body as ReadableStream<Uint8Array>).getReader()
    await reader.read()
    const { pid } = (await Bun.file(RECORD).json()) as { pid: number }
    await reader.cancel()
    let alive = true
    for (let tries = 0; alive && tries < 50; tries++) {
        await Bun.sleep(50)
        try {
            process.kill(pid, 0)
        } catch {
            alive = false
        }
    }
    expect(alive).toBe(false)
})

// 44.30 — A BRIDGE STOPPED BY A SIGNAL TAKES ITS RUN WITH IT: the bridge is sent SIGTERM mid-turn. THE
// REVERT: drop the bridge's signal handlers; it exits without reaching `claudeTurn`'s `finally`, and the
// fake, orphaned, still answers a signal 0. Drop the `endNow` listener from `claudeTurn` and
// `removeEveryScratchDirectory` from the handler, which each remove it; its `mcp.json` stands.
test('a bridge stopped by a signal kills its Claude Code run — 44.30', async () => {
    const { running } = await pairBridge('signaled')
    const answer = await ask('signaled', 'code', 'hang')
    const reader = (answer.body as ReadableStream<Uint8Array>).getReader()
    await reader.read()
    const { pid, configPath } = (await Bun.file(RECORD).json()) as {
        pid: number
        configPath: string
    }
    expect(await Bun.file(configPath).exists()).toBe(true)
    running.kill('SIGTERM')
    expect(await running.exited).toBe(143)
    expect(await Bun.file(configPath).exists()).toBe(false)
    let alive = true
    for (let tries = 0; alive && tries < 50; tries++) {
        await Bun.sleep(50)
        try {
            process.kill(pid, 0)
        } catch {
            alive = false
        }
    }
    if (alive) process.kill(pid, 'SIGKILL')
    await reader.cancel()
    expect(alive).toBe(false)
})

/** A directory of the test's own, holding `files`, removed once the file's tests are done. */
async function scratch(files: Record<string, unknown>): Promise<string> {
    const directory = `${Bun.env.TMPDIR ?? '/tmp'}/abide-bridge-${process.pid}-${crypto.randomUUID()}`
    for (const [name, content] of Object.entries(files))
        await Bun.write(`${directory}/${name}`, JSON.stringify(content))
    SCRATCH.push(directory)
    return directory
}

/** The status `lines` yields first that `holds`, or a throw where none does within 5 seconds a step. */
async function statusWhere(
    lines: AsyncGenerator<Status>,
    holds: (status: Status) => boolean,
): Promise<Status> {
    for (;;) {
        const status = await nextStatus(lines)
        if (holds(status)) return status
    }
}

/** The pairing a status's link asks for, as the bridge's link handler reads it. */
function pairingIn(status: { link: string }): Pairing {
    return pairingOf(status.link) as Pairing
}

// 44.15, 44.29, 44.58 — THE VISITOR'S OWN MCP SERVERS, AS THE TOOLS GIVEN NAME THEM: the visitor passed
// two servers and granted one tool of one and all of the other; the site asked for the one tool. The
// turn gets that server alone, its tool left to auto mode, and the `--mcp-config` is never Claude
// Code's own.
// THE REVERT: hand `grant.servers` every configured server, and `mail` is in the turn's config.
test('a turn gets the MCP servers of the tools it was given, and no other — 44.15, 44.29, 44.58', async () => {
    const directory = await scratch({
        'sources.json': {
            mcpServers: {
                calendar: { command: 'calendar-server' },
                mail: { command: 'mail-server' },
            },
        },
    })
    await pairBridge('servers', undefined, [
        '--mcp-config',
        `${directory}/sources.json`,
        '--tools',
        'mcp__calendar__meetings,mcp__mail',
    ])
    await events(
        await ask('servers', 'code', 'who am I?', undefined, {
            tools: ['mcp__calendar__meetings'],
        }),
    )
    const { args, config } = (await Bun.file(RECORD).json()) as {
        args: string[]
        config: { mcpServers: Record<string, unknown> }
    }
    expect(Object.keys(config.mcpServers).sort()).toEqual([
        'abide_bridge',
        'app',
        'calendar',
    ])
    expect(config.mcpServers.calendar).toEqual({ command: 'calendar-server' })
    const allowed = args.indexOf('--allowedTools')
    expect(args.slice(allowed + 1, allowed + 3)).toEqual([
        'mcp__app',
        '--tools',
    ])
    expect(args[args.indexOf('--tools') + 1]).toBe('')
    expect(args).not.toContain(`${directory}/sources.json`)
})

/** `caller`'s answer to the permission prompt `id`, through the app's `permit` handler. */
function permitAs(
    caller: string,
    id: string,
    allow: boolean,
    answers?: Record<string, string>,
): Promise<Response> {
    return Bun.fetch(`${base}/permit`, {
        method: 'POST',
        headers: { ...asPage(caller), 'content-type': 'application/json' },
        body: JSON.stringify({ id, allow, answers }),
    })
}

/**
 * The events of a conversation of `caller`'s that holds a permission prompt, the prompt answered
 * `allow` by `caller` the moment it arrives — and what another browser, and a second answer, were
 * answered.
 */
async function answeringPrompt(
    caller: string,
    allow: boolean,
): Promise<{ events: AssistantEvent[]; stranger: number; again: number }> {
    const answer = await ask(caller, 'code', 'permission, who am I?')
    expect(answer.status).toBe(200)
    const found: AssistantEvent[] = []
    let stranger = 0
    let again = 0
    for await (const line of readLines(
        answer.body as ReadableStream<Uint8Array>,
    )) {
        if (line === '') continue
        const event = JSON.parse(line) as AssistantEvent
        found.push(event)
        if (event.type !== 'permission') continue
        stranger = (await permitAs('stranger', event.id, true)).status
        expect((await permitAs(caller, event.id, allow)).status).toBe(204)
        again = (await permitAs(caller, event.id, allow)).status
    }
    return { events: found, stranger, again }
}

// 44.81, 44.83 — A PERMISSION PROMPT IS THE PAGE'S TO ANSWER: Claude Code asks whether `Bash` may run,
// the conversation yields it as a `permission` event, and the paired browser's answer is what Claude
// Code is told — the call's input handed back where it is allowed. Another browser cannot answer it,
// and an answered prompt is not waiting any more. THE REVERTS: drop the `permit` frame `permit` pushes,
// and the turn waits out the deadline instead; look the bridge up by any pairing, and the stranger is
// answered 204.
test('a permission prompt is answered by the paired page alone — 44.81, 44.83', async () => {
    await pairBridge('prompted')
    const allowed = await answeringPrompt('prompted', true)
    const prompt = allowed.events.find((event) => event.type === 'permission')
    expect(prompt).toMatchObject({
        type: 'permission',
        name: 'Bash',
        input: { command: 'ls' },
    })
    expect(allowed.stranger).toBe(404)
    expect(allowed.again).toBe(404)
    const said = (events: AssistantEvent[]): string => {
        let text = ''
        for (const event of events)
            if (
                event.type === 'content_block_delta' &&
                event.delta.type === 'text_delta'
            )
                text += event.delta.text
        return text
    }
    expect(said(allowed.events)).toContain(
        'permission {"behavior":"allow","updatedInput":{"command":"ls"}}',
    )
    expect(allowed.events.at(-1)).toMatchObject({ type: 'message_stop' })
    const denied = await answeringPrompt('prompted', false)
    expect(said(denied.events)).toContain('permission {"behavior":"deny"')
})

// 44.129 — A QUESTION'S ANSWER GOES BACK IN ITS INPUT, AND INTO NO OTHER TOOL'S: `Bash` is refused the
// answers and still waits to be allowed. THE REVERTS: drop `answers` from the `permit` frame, and the
// question runs with none; drop the 400, and `Bash` is answered 204.
test('a question runs with the answers the page gave it, and no other tool takes any — 44.129', async () => {
    await pairBridge('questioned')
    const answers = { 'Which day?': 'Monday' }
    const answering = async (
        prompt: string,
    ): Promise<{ statuses: number[]; said: string }> => {
        const answer = await ask('questioned', 'code', prompt)
        const statuses: number[] = []
        let said = ''
        for await (const line of readLines(
            answer.body as ReadableStream<Uint8Array>,
        )) {
            if (line === '') continue
            const event = JSON.parse(line) as AssistantEvent
            if (event.type === 'permission') {
                const given = await permitAs(
                    'questioned',
                    event.id,
                    true,
                    answers,
                )
                statuses.push(given.status)
                if (given.status !== 204)
                    statuses.push(
                        (await permitAs('questioned', event.id, true)).status,
                    )
            } else if (
                event.type === 'content_block_delta' &&
                event.delta.type === 'text_delta'
            )
                said += event.delta.text
        }
        return { statuses, said }
    }
    const question = await answering('permission AskUserQuestion, who am I?')
    expect(question.statuses).toEqual([204])
    expect(question.said).toContain(
        `"updatedInput":${JSON.stringify({ questions: [{ question: 'Which day?' }], answers })}`,
    )
    const command = await answering('permission, who am I?')
    expect(command.statuses).toEqual([400, 204])
    expect(command.said).toContain('"updatedInput":{"command":"ls"}}')
})

// 44.128 — A CLAUDE CODE WITH NO AUTO MODE SAYS TO UPDATE IT, and runs where the visitor named a mode it
// has. THE REVERTS: drop `lacksAutoMode`, and the turn fails with the flag's own error; lay `auto` on
// whatever the visitor named, and the second turn fails too.
test('a Claude Code too old for auto mode fails saying to update it, and runs in a mode the visitor named — 44.81, 44.128', async () => {
    const old = { FAKE_NO_AUTO: '1' }
    await pairBridge('old', undefined, [], old)
    const failed = await (await ask('old', 'code', 'who am I?')).text()
    expect(failed).toContain('claude update')
    await pairBridge(
        'fallback',
        undefined,
        ['--permission-mode', 'acceptEdits'],
        old,
    )
    const told = await events(await ask('fallback', 'code', 'who am I?'))
    expect(told.at(-1)).toMatchObject({ type: 'message_stop' })
})

// 44.82 — A BRIDGE RUN `--full` GIVES A TURN EVERYTHING `claude` HAS: no `--tools`, no setting source
// and no MCP server taken away, the visitor's own options passed as they gave them, whatever the site
// asked for — and it says so as it connects. THE REVERT: pass `full: false` from the CLI, and it
// connects saying nothing of it.
test('a bridge run --full gives a turn everything claude has — 44.82', async () => {
    const { said } = await pairBridge(
        'full',
        undefined,
        ['--mcp-config', '/visitor/servers.json'],
        {},
        ['--full'],
    )
    expect(said).toContain('everything your Claude Code can')
    await events(
        await ask('full', 'code', 'who am I?', undefined, {
            tools: ['WebSearch'],
        }),
    )
    const { args, config } = (await Bun.file(RECORD).json()) as {
        args: string[]
        config: { mcpServers: Record<string, unknown> }
    }
    expect(args).not.toContain('--tools')
    expect(args).not.toContain('--setting-sources')
    expect(args).not.toContain('--strict-mcp-config')
    expect(args).toContain('/visitor/servers.json')
    expect(args[args.indexOf('--permission-mode') + 1]).toBe('auto')
    expect(Object.keys(config.mcpServers).sort()).toEqual([
        'abide_bridge',
        'app',
    ])
})

// 44.58, 44.60, 44.61 — WHAT THE PAIRING ASKED FOR AND CANNOT BE GIVEN REACHES THE PAGE, and a server added
// since is found at the next turn: the visitor's Claude Code configuration — read where they passed no
// `--mcp-config` — holds no `calendar`, so the status says `mcp__calendar__meetings` is missing; with it
// added, the next turn runs with it and the status says nothing is. THE REVERTS: drop the `missing`
// report the bridge makes once it pairs, and the status never says the tool is missing; read the
// configuration once per bridge rather than per turn, and the turn runs without `calendar`; say the
// paired code's missing tools rather than each stream's own, and the stream asking for none hears of one.
test('the status says what the pairing asked for that the bridge cannot give — 44.58, 44.60, 44.61', async () => {
    const home = await scratch({ '.claude.json': { mcpServers: {} } })
    const lines = await statusOf('missing', 'asking')
    const unpaired = await nextStatus(lines)
    expect(unpaired).toMatchObject({ paired: false, missing: [] })
    const [command = '', granted = ''] = unpaired.command.split(' -- ')
    expect(granted).toBe('--tools WebSearch,mcp__calendar__meetings')
    expect(pairingIn(unpaired).tools).toEqual([
        'WebSearch',
        'mcp__calendar__meetings',
    ])
    await pairBridge('missing', command.split(' ').at(-1), granted.split(' '), {
        CLAUDE_CONFIG_DIR: home,
    })
    expect(
        (await statusWhere(lines, (status) => status.missing.length > 0))
            .missing,
    ).toEqual(['mcp__calendar__meetings'])
    // A second stream on the page whose code asks for no tool is told of none missing.
    const askingNone = await statusOf('missing')
    expect(
        await statusWhere(askingNone, (status) => status.paired),
    ).toMatchObject({ missing: [] })
    await askingNone.return(undefined)

    await Bun.write(
        `${home}/.claude.json`,
        JSON.stringify({
            mcpServers: { calendar: { command: 'calendar-server' } },
        }),
    )
    await events(
        await ask('missing', 'code', 'who am I?', undefined, {
            tools: ['WebSearch', 'mcp__calendar__meetings'],
        }),
    )
    const { config } = (await Bun.file(RECORD).json()) as {
        config: { mcpServers: Record<string, unknown> }
    }
    expect(config.mcpServers.calendar).toEqual({ command: 'calendar-server' })
    expect(
        await statusWhere(lines, (status) => status.missing.length === 0),
    ).toMatchObject({ paired: true, missing: [] })
    await lines.return(undefined)
})

// 44.59 — A PAIRED PAGE STILL OFFERS A PAIRING, and the bridge it pairs takes the standing one's place
// at once: no waiting out the old one's grace (44.22, 44.26). THE REVERT: mint no code while a bridge
// is paired, and the paired status carries no command to run.
test('a paired status carries a command that replaces the paired bridge — 44.59', async () => {
    const lines = await statusOf('again')
    const first = await nextStatus(lines)
    const { running: standing } = await pairBridge(
        'again',
        first.command.split(' ').at(-1),
    )
    const paired = await statusWhere(lines, (status) => status.paired)
    expect(paired.command).not.toBe(first.command)
    await pairBridge('again', paired.command.split(' ').at(-1))
    expect(
        await Promise.race([
            standing.exited,
            Bun.sleep(HANG_MILLISECONDS).then(() => 'still running'),
        ]),
    ).toBe(0)
    expect(
        (await events(await ask('again', 'code', 'who am I?'))).at(-1),
    ).toMatchObject({ type: 'message_stop' })
    await lines.return(undefined)
})

// 44.63 — WHO A CODE WAS MINTED FOR, without spending it: the same for every code one browser mints signed
// out, and for every code one sign-in mints at any browser, and different for anyone else. THE REVERT:
// name the browser alone whoever is signed in, and Ann at two browsers is two holders. And a holder
// is TEXT, the key the bridge files consent under: interpolate the raw signature and the account
// holder is UTF-8-decoded random bytes, `account.` plus replacement characters.
test('a code names who it was minted for, without being spent — 44.63', async () => {
    const holder = async (caller: string): Promise<string | undefined> =>
        (
            await askerOf({
                site: base,
                code: await pairingCode(caller),
            })
        ).holder
    const signedOut = await holder('held-one')
    expect(signedOut).toBeString()
    expect(await holder('held-one')).toBe(signedOut)
    expect(await holder('held-two')).not.toBe(signedOut)
    await signIn('held-ann-here', 'ann')
    await signIn('held-ann-there', 'ann')
    await signIn('held-bob', 'bob')
    const ann = await holder('held-ann-here')
    expect(await holder('held-ann-there')).toBe(ann)
    expect(await holder('held-bob')).not.toBe(ann)
    expect(ann).not.toBe(signedOut)
    expect(ann).toMatch(/^account\.[\w-]+$/)
    expect(signedOut).toMatch(/^browser\.[\w-]+$/)

    const code = await pairingCode('held-one')
    // 44.42 — beside the holder, the app's name, which the question shows with the site.
    const asker = await askerOf({ site: base, code })
    expect(asker.holder).toBe(signedOut)
    expect(asker.name).toBeString()
    expect(asker.name).not.toBe('')
    await pairBridge('held-one', code)
    const spent = await Bun.fetch(`${base}${BRIDGE_ADDRESS}?holder=${code}`)
    expect(spent.status).toBe(403)
    await spent.text()
})

// 44.62, 44.88 — AN ALLOWED SITE PAIRS UNASKED ONLY FOR WHOEVER IT WAS ALLOWED FOR. The visitor allows
// a link minted for their browser; the next link minted there pairs unasked, while one minted at
// another browser — an attacker's own code, put in front of them — and one asking for a tool beyond the
// ones allowed are both asked. THE REVERT: have `allowedAs` match the site alone, and the attacker's
// link pairs unasked: asked twice rather than three times.
test('an allowed site pairs unasked only for the holder it was allowed for — 44.62, 44.88', async () => {
    const allowed = `${await scratch({})}/allowed.json`
    const asked: boolean[] = []
    const answers: Answer[] = ['allow', 'deny', 'allow', 'siteTools']
    const visitor = async (
        _question: unknown,
        offerSiteTools: boolean,
    ): Promise<Answer> => {
        asked.push(offerSiteTools)
        return answers.shift() ?? 'deny'
    }
    const link = async (
        caller: string,
        tools: string[] = [],
        full = false,
    ): Promise<Pairing> => ({
        site: base,
        code: await pairingCode(caller),
        version: BRIDGE_VERSION,
        tools,
        full,
        choose: false,
        agents: true,
        agent: undefined,
    })
    const consent = async (pairing: Pairing): Promise<Pairing | undefined> =>
        (
            await consented(
                pairing,
                SETTINGS_KEPT_NONE,
                [{ name: 'claudeCode', command: 'claude' }],
                allowed,
                visitor,
                async () => undefined,
                () => {},
                () => {},
            )
        )?.pairing
    expect(await consent(await link('victim'))).toBeDefined()
    expect(await consent(await link('victim'))).toBeDefined()
    expect(await consent(await link('attacker'))).toBeUndefined()
    expect(await consent(await link('victim', ['WebSearch']))).toBeDefined()
    // 44.86 — the site's own tools alone are offered only where a link asks for this machine's.
    expect(asked).toEqual([false, false, true])
    // An ask for full access is offered them too, and only the site's own tools, once chosen, are
    // what the site gets unasked from then on, whatever it asks for.
    expect(
        await consent(await link('victim', ['WebSearch'], true)),
    ).toMatchObject({
        tools: [],
        full: false,
    })
    expect(
        await consent(await link('victim', ['WebSearch'], true)),
    ).toMatchObject({
        tools: [],
        full: false,
    })
    expect(await consent(await link('victim', ['WebFetch']))).toMatchObject({
        tools: [],
        full: false,
    })
    expect(asked).toEqual([false, false, true, true])
    // A code the site names no holder for is asked every time: nothing is kept for it.
    const unminted: Pairing = {
        site: base,
        code: 'unminted',
        version: BRIDGE_VERSION,
        tools: [],
        full: false,
        choose: false,
        agents: true,
        agent: undefined,
    }
    answers.push('allow', 'allow')
    expect(await consent(unminted)).toBeDefined()
    expect(await consent(unminted)).toBeDefined()
    expect(asked).toEqual([false, false, true, true, false, false])
})

// 44.3 — a transcript ending on the model's own turn is refused before any agent is reached.
test('a transcript that does not end on a user turn is refused — 44.3', async () => {
    const answer = await Bun.fetch(`${base}/ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            via: 'api',
            messages: [{ role: 'assistant', content: 'hello' }],
        }),
    })
    expect(answer.status).toBe(400)
    expect(await answer.text()).toContain('44.3')
})

// 44.39 — ONE SHAPE FOR EVERY AGENT: a turn written as a string reaches an `Agent` as the one text
// piece it stands for, and a turn written as pieces as those pieces. An agent an app wrote records
// the turns it is handed. THE REVERT: push a string turn's `content` as written in `converse`; the
// first and last turns read as strings where one text piece each is due.
test('an agent is handed every turn as its pieces, a string as one text piece — 44.39', async () => {
    const handed: unknown[] = []
    const recording: Agent = {
        async *run(turns) {
            handed.push(...turns)
        },
    }
    const pieces = [{ type: 'text' as const, text: 'the total is $731' }]
    for await (const _ of assistant(
        [
            { role: 'user', content: 'what is the total?' },
            { role: 'assistant', content: pieces },
            { role: 'user', content: 'and the fee?' },
        ],
        recording,
    ));
    expect(handed).toEqual([
        {
            role: 'user',
            content: [{ type: 'text', text: 'what is the total?' }],
        },
        { role: 'assistant', content: pieces },
        { role: 'user', content: [{ type: 'text', text: 'and the fee?' }] },
    ])
})

// The Messages API's own blocks: a picture, and a statement as a PDF.
const SNAPSHOT = {
    type: 'image',
    source: { type: 'base64', media_type: 'image/png', data: 'iVBORw==' },
}
const STATEMENT = {
    type: 'document',
    source: { type: 'base64', media_type: 'application/pdf', data: 'JVBERg==' },
    title: 'statement.pdf',
}
const FEES = {
    type: 'search_result',
    source: 'https://bank.example/fees',
    title: 'Fees',
    content: [{ type: 'text', text: 'The Q3 fee was $731.' }],
}

// A transcript showing an image and a document: a question about them, beside the turns before.
const LOOKED_AT = [
    { role: 'user', content: 'earlier question' },
    { role: 'assistant', content: 'earlier answer' },
    {
        role: 'user',
        content: [{ type: 'text', text: 'what is this?' }, SNAPSHOT, STATEMENT],
    },
]

/** Asks over `messages` as written, through the agent `via`, as the browser `caller`. */
function askWith(
    caller: string,
    via: 'api' | 'code',
    messages: unknown[],
): Promise<Response> {
    return Bun.fetch(`${base}/ask`, {
        method: 'POST',
        headers: {
            ...asPage(caller),
            'content-type': 'application/json',
            accept: 'application/jsonl',
        },
        body: JSON.stringify({ via, messages }),
    })
}

// 44.36, 44.37 — AN ATTACHMENT IS THE ASKER'S TO SHOW, AND ONE A MODEL TAKES: refused 400 before any
// agent runs. THE REVERTS: drop the role check and the model is handed a document as its own
// turn; drop the type check and an SVG, or an HTML document, reaches the API, which refuses it there;
// read `source` unchecked and an image in the old `{ data, mimeType }` shape throws a 500. Asked of
// a handler typing its transcript as no more than a list: one typed `AssistantMessage[]` refuses all
// of these at 422 first, by its own schema, and never reaches the rule.
test("an image or document a model cannot take, or one in a turn not the user's, is refused — 44.36, 44.37", async () => {
    const refusal = async (messages: unknown[]) => {
        const answer = await Bun.fetch(`${base}/askLoose`, {
            method: 'POST',
            headers: {
                ...asPage('one'),
                'content-type': 'application/json',
                accept: 'application/jsonl',
            },
            body: JSON.stringify({ messages }),
        })
        const text = await answer.text()
        return `${answer.status} ${/RULEBOOK (44\.\d+)/.exec(text)?.[1]}`
    }
    const ask = (piece: unknown) => [{ role: 'user', content: [piece] }]
    expect(
        await refusal(
            ask({
                type: 'image',
                source: {
                    type: 'base64',
                    media_type: 'image/svg+xml',
                    data: 'PHN2Zz4=',
                },
            }),
        ),
    ).toBe('400 44.36')
    expect(
        await refusal(
            ask({
                type: 'document',
                source: {
                    type: 'base64',
                    media_type: 'text/html',
                    data: 'PHA+',
                },
            }),
        ),
    ).toBe('400 44.36')
    expect(
        await refusal(
            ask({ type: 'image', data: 'iVBORw==', mimeType: 'image/png' }),
        ),
    ).toBe('400 44.36')
    expect(
        await refusal([
            { role: 'user', content: 'look' },
            { role: 'assistant', content: [STATEMENT] },
            { role: 'user', content: 'well?' },
        ]),
    ).toBe('400 44.37')
    expect(
        await refusal([
            { role: 'user', content: 'look' },
            { role: 'assistant', content: [FEES] },
            { role: 'user', content: 'well?' },
        ]),
    ).toBe('400 44.37')
})

// 44.36 — A SOURCE ABIDE CARRIES NO BYTES OF IS THE API'S TO JUDGE: an image at a URL, a document
// uploaded to the Files API, and a search result reach the model as written, in their place. THE
// REVERT: refuse a source with no `data` as before, and the URL image is refused — `400` where the
// model's answer is due.
test('an image at a URL, an uploaded document and a search result reach the model as written — 44.36, 44.38', async () => {
    const fetched = {
        type: 'image',
        source: { type: 'url', url: 'https://bank.example/receipt.png' },
    }
    const uploaded = {
        type: 'document',
        source: { type: 'file', file_id: 'file_011' },
        title: 'Q3 statement',
        citations: { enabled: true },
    }
    const content = [
        { type: 'text', text: 'do these agree?' },
        fetched,
        uploaded,
        FEES,
    ]
    const answer = await askWith('one', 'api', [{ role: 'user', content }])
    expect(answer.status).toBe(200)
    expect(await events(answer)).toContainEqual({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text: `saw ${JSON.stringify(content)}` },
    })
})

// 44.103 — CLAUDE CODE CACHES FOR AN HOUR AFTER THE TRANSCRIPT, and the API refuses a five-minute
// breakpoint ahead of an hour's, so one is refused here by name rather than by Claude Code's 400. THE
// REVERT: drop the check in `agent.bridge`'s `run`, and the turn is handed on to a bridge
// nobody paired — `409` where `400 44.103` is due.
test('agent.bridge refuses a block cached for less than an hour, a search result’s inner text too — 44.103', async () => {
    const refusal = async (piece: unknown) => {
        const answer = await askWith('one', 'code', [
            { role: 'user', content: [{ type: 'text', text: 'well?' }, piece] },
        ])
        const text = await answer.text()
        return `${answer.status} ${/RULEBOOK (44\.\d+)/.exec(text)?.[1]}`
    }
    expect(
        await refusal({ ...STATEMENT, cache_control: { type: 'ephemeral' } }),
    ).toBe('400 44.103')
    expect(
        await refusal({
            ...FEES,
            content: [
                {
                    type: 'text',
                    text: 'The Q3 fee was $731.',
                    cache_control: { type: 'ephemeral', ttl: '5m' },
                },
            ],
        }),
    ).toBe('400 44.103')
})

// 44.38 — AN IMAGE OR A DOCUMENT IN THE TRANSCRIPT REACHES THE MODEL AS ITS BLOCK, unchanged, in its
// place in its turn: the scripted API answers the last turn's content back as it came. THE REVERT:
// keep text alone in `blocksOf` and the model sees the question alone.
test('agent.claudeApi shows a transcript image and document to the model in their place — 44.38', async () => {
    const seen = await events(await askWith('one', 'api', LOOKED_AT))
    expect(seen).toContainEqual({
        type: 'content_block_delta',
        index: 0,
        delta: {
            type: 'text_delta',
            text: `saw ${JSON.stringify([
                { type: 'text', text: 'what is this?' },
                SNAPSHOT,
                STATEMENT,
            ])}`,
        },
    })
})

// 44.5 — CLAUDE CODE IS SENT ONE MESSAGE, earlier turns folded above the last and the image and the
// document in their place, as Messages API blocks. THE REVERT: fold the pieces to text and both are
// dropped from what Claude Code was sent.
test('Claude Code is sent a transcript image and document in their place in the one message — 44.5', async () => {
    await pairBridge('four')
    await events(await askWith('four', 'code', LOOKED_AT))
    const record = (await Bun.file(RECORD).json()) as { prompt: unknown }
    expect(record.prompt).toEqual([
        {
            type: 'text',
            text: '<conversation>\n<user>\nearlier question\n</user>\n<assistant>\nearlier answer\n</assistant>\n</conversation>\n\nwhat is this?\n',
        },
        SNAPSHOT,
        STATEMENT,
    ])
})

// An answer as the API streamed it, with what its own tools wrote and a field `AssistantContent` names
// for no block: a call's `caller`.
const SEARCHED = [
    { role: 'user', content: 'what is the fee now?' },
    {
        role: 'assistant',
        content: [
            {
                type: 'server_tool_use',
                id: 'srvtoolu_1',
                name: 'web_search',
                input: { query: 'Q3 fee' },
            },
            {
                type: 'web_search_tool_result',
                tool_use_id: 'srvtoolu_1',
                content: [
                    {
                        type: 'web_search_result',
                        url: 'https://bank.example/fees',
                        title: 'Fees',
                        encrypted_content: 'abc',
                    },
                ],
            },
            {
                type: 'thinking',
                thinking: '',
                signature: 'sig',
            },
            {
                type: 'tool_use',
                id: 'toolu_1',
                name: 'lookup',
                input: { account: 'checking' },
                caller: { type: 'direct' },
            },
        ],
    },
    {
        role: 'user',
        content: [
            {
                type: 'tool_result',
                tool_use_id: 'toolu_1',
                content: '[731]',
            },
            SNAPSHOT,
        ],
    },
]

// 44.105, 44.38 — AN ANSWER GOES BACK AS IT CAME, through a handler typing its transcript
// `AssistantMessage[]`: the schema compiled from it takes what the API's own tools wrote and every
// field a block the model writes came with. THE REVERT: drop the index signature from `tool_use` in
// `AssistantContent`, and the turn is refused 422 — `messages.1.content` matching none of its shapes.
test('a transcript holding what the API streamed passes the AssistantMessage schema — 44.105, 44.38', async () => {
    const answer = await askWith('one', 'api', SEARCHED)
    expect(answer.status).toBe(200)
    await answer.text()
})

// 44.5 — WHAT THE API'S OWN TOOLS WROTE IS ANOTHER RUN'S, and Claude Code is handed none of it. THE
// REVERT: hand on every block but words, calls and reasoning in `foldedContent`, and the search's two
// blocks reach Claude Code as blocks it refuses.
test('Claude Code is sent none of what the API’s own tools wrote — 44.5', async () => {
    await pairBridge('four')
    await events(await askWith('four', 'code', SEARCHED))
    const record = (await Bun.file(RECORD).json()) as { prompt: unknown }
    expect(record.prompt).toEqual([
        {
            type: 'text',
            text: '<conversation>\n<user>\nwhat is the fee now?\n</user>\n<assistant>\n\n\n\n<tool_use name="lookup">{"account":"checking"}</tool_use>\n</assistant>\n</conversation>\n\n<tool_result>[731]</tool_result>\n',
        },
        SNAPSHOT,
    ])
})

// 44.6, 42.12 — A TOOL IS CALLED THROUGH THE APP ANSWERING THE CONVERSATION, not whichever `App` the
// process built last: two held in one process, the second stopped, and the first still lists and
// calls its tools. THE REVERT: build the `McpSurface` in `bootApp` over `RPC_SERVER.raw` rather than
// the app's own `fetch`, and set that to `fetch` alone; the stopped app answers the tool call, and its
// result reads "the app is stopping".
test('a tool is called through the app answering the conversation — 44.6, 42.12', async () => {
    await Bun.write(
        `${app}/host.ts`,
        `import { servedBuild } from '${SERVER}/appBuild.ts'
import { bootApp } from '${SERVER}/createApp.ts'

const served = await servedBuild('${app}', '${app}/.abide', undefined)
const boot = () => bootApp(served.origin, served.load)
const first = await boot()
const second = await boot()
await second.stop()
const answer = await first.fetch(new Request('http://app.test/ask', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/jsonl', cookie: 'who=ada' },
    body: JSON.stringify({ via: 'api', messages: [{ role: 'user', content: 'who am I?' }] }),
}))
console.log(JSON.stringify({ status: answer.status, text: await answer.text() }))
`,
    )
    const printed = await lastLinePrinted<{ status: number; text: string }>(
        ['bun', `${app}/host.ts`],
        { cwd: app, env: environment },
    )
    expect(printed.status).toBe(200)
    expect(printed.text).toContain('"text":"saw \\"ada\\""')
})

// 44.77, 44.78, 44.79 — THE NATIVE APP'S OWN BRIDGE: a request carrying the window's credential is
// paired with no code spent and no bridge running, its turn is given everything `claude` has (44.82),
// and its status lacks only an MCP tool whose server neither the user scope nor the `--mcp-config`
// its `onAgentArguments` names holds; the same request without the credential, or with another, is not
// paired at all. THE REVERTS: read `local` as `false` in `fromNativeWindow`, and the window's status
// is unpaired and its turn refused 409; pass `full: false` to the local core, and `--tools` reads
// empty; pass `claudeArgs: () => []` to the local core, and the turn runs without the `--mcp-config`
// (44.78); answer `outside` from `missingFor` without `unsourced`, and `mcp__radar__search` reads missing.
// `claude` is on the `PATH` ASSIGNED after start, as 44.80 assigns the login shell's, never the one
// the process started with — bun's `which` and `spawn` read that one unless handed the current: drop
// `{ PATH: Bun.env.PATH ?? '' }` from `localStands` and the window reads unpaired; drop `env` from
// `claudeTurn`'s spawn and the turn finds no `claude`.
test('the native app’s window is paired with this machine’s Claude Code — 44.77, 44.78, 44.79', async () => {
    const configured = await scratch({
        '.claude.json': {
            mcpServers: {
                calendar: { type: 'http', url: 'http://calendar.test' },
            },
        },
        // An MCP server the app's own `onAgentArguments` hands Claude Code, outside the user scope.
        'radar.json': {
            mcpServers: { radar: { type: 'http', url: 'http://radar.test' } },
        },
    })
    const RADAR = `${configured}/radar.json`
    const shim = `${configured}/bin/claude`
    await Bun.write(shim, `#!/bin/sh\nexec bun ${FAKE_CLAUDE} "$@"\n`)
    await spawned(['chmod', '+x', shim])
    // Started as from the Finder: a `PATH` holding `bun` and no `claude` of this machine's.
    await spawned(['mkdir', '-p', `${configured}/launchd`])
    await spawned(['ln', '-s', process.execPath, `${configured}/launchd/bun`])
    const launchd = `${configured}/launchd:/usr/bin:/bin`
    await Bun.write(
        `${app}/native.ts`,
        `import { servedBuild } from '${SERVER}/appBuild.ts'
import { serveLocally } from '${SERVER}/bridgeRelay.ts'
import { bootApp } from '${SERVER}/createApp.ts'
import { onAgentArguments } from '${SERVER}/hooks.ts'

const served = await servedBuild('${app}', '${app}/.abide', undefined)
const app = await bootApp(served.origin, served.load)
onAgentArguments(() => ['--mcp-config', '${RADAR}'])
process.env.PATH = '${configured}/bin:' + process.env.PATH
await serveLocally('window-secret')
const page = (credential: string) => ({ cookie: 'who=ada; abide-caller=desk' + credential })
const status = async (credential: string) => {
    const answer = await app.fetch(new Request('http://app.test/__abide/pairing', { headers: page(credential) }))
    return answer.json()
}
const ask = async (credential: string) => {
    const answer = await app.fetch(new Request('http://app.test/ask', {
        method: 'POST',
        headers: { ...page(credential), 'content-type': 'application/json', accept: 'application/jsonl' },
        body: JSON.stringify({ via: 'code', config: { tools: ['WebSearch', 'mcp__calendar__meetings', 'mcp__radar__search', 'mcp__nowhere__x'] }, messages: [{ role: 'user', content: 'who am I?' }] }),
    }))
    return { status: answer.status, text: await answer.text() }
}
// The tools asked for are ABIDE_BRIDGE_TOOLS', which this app is started with.
const window = await status('; abide-native-credential=window-secret')
const stranger = await status('; abide-native-credential=guessed')
const asked = await ask('; abide-native-credential=window-secret')
const refused = await ask('')
await app.stop()
console.log(JSON.stringify({ window, stranger, asked, refused }))
process.exit(0)
`,
    )
    const printed = await lastLinePrinted<{
        window: { paired: boolean; missing: string[] }
        stranger: { paired: boolean }
        asked: { status: number; text: string }
        refused: { status: number }
    }>(['bun', `${app}/native.ts`], {
        cwd: app,
        env: {
            ...environment,
            PATH: launchd,
            CLAUDE_CONFIG_DIR: configured,
            ABIDE_BRIDGE_TOOLS:
                'WebSearch,mcp__calendar__meetings,mcp__radar__search,mcp__nowhere__x',
        },
    })
    expect(printed.window).toMatchObject({
        paired: true,
        missing: ['mcp__nowhere__x'],
    })
    expect(printed.stranger.paired).toBe(false)
    expect(printed.asked.status).toBe(200)
    expect(printed.asked.text).toContain('"text":"saw \\"ada\\""')
    expect(printed.refused.status).toBe(409)
    const record = (await Bun.file(RECORD).json()) as {
        args: string[]
        config: { mcpServers: Record<string, unknown> }
    }
    expect(record.args).not.toContain('--tools')
    expect(record.args).not.toContain('--strict-mcp-config')
    expect(record.args.indexOf(RADAR)).toBe(
        record.args.indexOf('--mcp-config') + 1,
    )
    expect(Object.keys(record.config.mcpServers).sort()).toEqual([
        'abide_bridge',
        'app',
    ])
})

// 44.100 — A CONVERSATION NOBODY ASKED FOR, from a timer or `onStart`: in the native app it runs as the
// window's person, on this machine's Claude Code, its tools answered as the window's last request
// was; before the window has asked anything it runs as the window signed out, its credential alone, a
// request without the credential does not stand in for the window, and a timer a browser's request
// set keeps that request, so a browser cannot launder a turn through one. THE REVERT: drop
// `noteWindow` from `App.fetch`, and `after` sees `nobody` as `before` does; drop the credential
// `windowAsker` falls back to, and `before` throws outside a request.
test('a conversation outside a request runs as the native app’s window — 44.100', async () => {
    const configured = await scratch({})
    const shim = `${configured}/bin/claude`
    await Bun.write(shim, `#!/bin/sh\nexec bun ${FAKE_CLAUDE} "$@"\n`)
    await spawned(['chmod', '+x', shim])
    await Bun.write(
        `${app}/unasked.ts`,
        `import { servedBuild } from '${SERVER}/appBuild.ts'
import { assistant } from '${SERVER}/assistant.ts'
import { serveLocally } from '${SERVER}/bridgeRelay.ts'
import { bootApp } from '${SERVER}/createApp.ts'
import { agent } from '${SERVER}/agent.ts'

const served = await servedBuild('${app}', '${app}/.abide', undefined)
const app = await bootApp(served.origin, served.load)
process.env.PATH = '${configured}/bin:' + process.env.PATH
await serveLocally('window-secret')
const talk = async () => {
    try {
        let text = ''
        for await (const event of assistant([{ role: 'user', content: 'who am I?' }], agent.bridge(), { tools: true }))
            if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') text += event.delta.text
        return text
    } catch (thrown) {
        return 'threw ' + ((thrown as { status?: number }).status ?? 'outside')
    }
}
const visit = (cookie: string) => app.fetch(new Request('http://app.test/', { headers: { cookie } }))
const before = await talk()
await visit('who=ada; abide-caller=desk; abide-native-credential=window-secret')
await visit('who=eve; abide-caller=laptop')
const after = await talk()
const laundered = await app.run(
    () => new Promise<string>((resolve) => setTimeout(() => void talk().then(resolve), 0)),
    { request: new Request('http://app.test/', { headers: { cookie: 'who=eve; abide-caller=laptop' } }) },
)
await app.stop()
console.log(JSON.stringify({ before, after, laundered }))
process.exit(0)
`,
    )
    const printed = await lastLinePrinted<{
        before: string
        after: string
        laundered: string
    }>(['bun', `${app}/unasked.ts`], {
        cwd: app,
        env: { ...environment, CLAUDE_CONFIG_DIR: configured },
    })
    expect(printed.before).toContain('saw "nobody"')
    expect(printed.after).toContain('saw "ada"')
    expect(printed.laundered).toBe('threw 409')
})

// THE PIN IS THE ONE PLACE THE BRIDGE'S VERSION IS WRITTEN: abide names the bridge it is published
// beside, and the pairing command reads that one's own `package.json`. A pin that drifts from the
// workspace's bridge stops linking it, and the install fetches some other release from the registry.
// THE REVERT: pin `0.6.1`; this reads it where the bridge is 0.6.2.
test('abide depends on the bridge in this workspace, at its exact version', async () => {
    const abide = (await Bun.file(
        new URL('../package.json', import.meta.url),
    ).json()) as { dependencies: Record<string, string> }
    expect(abide.dependencies['@abide/bridge']).toBe(BRIDGE_VERSION)
})

// The bridge spells the relay's address out rather than importing it, so this is what holds the two
// sides to one address — apart, the bridge dials a path nothing answers.
test('the bridge dials the address the site relays at', () => {
    expect(BRIDGE_PATH).toBe(BRIDGE_ADDRESS)
})

// The same for the link's scheme — apart, the site shows a link no installed bridge opens.
test('the bridge opens the scheme the site writes its links in', () => {
    expect(PAIRING_SCHEME).toBe(BRIDGE_SCHEME)
})

/** What a bridge run to its end against a `fakeBridgeSite` misbehaving as `how` said, and the site saw. */
async function againstFakeSite(
    how:
        | 'drop'
        | 'hang'
        | 'lose'
        | 'mute'
        | 'refuse'
        | 'silent'
        | 'unpermitted'
        | 'vanish',
    replyMilliseconds: number,
    silenceMilliseconds?: number,
): Promise<{ exitCode: number; stderr: string; saw: string[] }> {
    const site = Bun.spawn(['bun', `${FIXTURES}fakeBridgeSite.ts`, how], {
        stdout: 'pipe',
        env: environment,
    })
    const reader = (site.stdout as ReadableStream<Uint8Array>).getReader()
    const decoder = new TextDecoder()
    let printed = ''
    while (!printed.includes('\n')) {
        const { done, value } = await reader.read()
        if (done) break
        printed += decoder.decode(value, { stream: true })
    }
    const origin = printed.slice(0, printed.indexOf('\n')).replace(/\/$/, '')
    try {
        const ran = await spawned(
            [
                'bun',
                `${FIXTURES}bridgeHost.ts`,
                origin,
                'code',
                FAKE_CLAUDE,
                String(replyMilliseconds),
                ...(silenceMilliseconds === undefined
                    ? []
                    : [String(silenceMilliseconds)]),
            ],
            { env: environment },
        )
        site.kill()
        for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            printed += decoder.decode(value, { stream: true })
        }
        return {
            exitCode: ran.exitCode,
            stderr: ran.stderr,
            saw: printed.split('\n').slice(1),
        }
    } finally {
        site.kill()
    }
}

/** The MCP server's reply to the record-mode fake's tool call. */
async function recordedReply(): Promise<unknown> {
    return ((await Bun.file(RECORD).json()) as { reply: unknown }).reply
}

// 44.46 — A TURN THE SITE MISSED PART OF IS ENDED, and reported failed: every report is refused, and
// the turn is one Claude Code never ends on its own. THE REVERT: drop the `abort` from `flush`; Claude
// Code runs on, and the bridge outlives the 15-second wait here.
test('a bridge ends a turn the site did not take a report of — 44.46', async () => {
    const { exitCode, saw } = await againstFakeSite('lose', 60_000)
    expect(exitCode).toBe(0)
    const failed = saw.find((line) => line.includes('"type":"fail"'))
    expect(failed).toContain('missed part of this turn')
    const { pid } = (await Bun.file(RECORD).json()) as { pid: number }
    expect(() => process.kill(pid, 0)).toThrow()
})

// 44.45 — A SITE THAT WENT AWAY MID-TURN IS SAID AS THE REDIAL, not as every report that then fails:
// the stream drops with the first report, and every post after it is refused. THE REVERT: drop
// `failingSaid = true` from `redial`; the refusal is said beside the redial.
test('a bridge says nothing of a report it posts while it redials — 44.45', async () => {
    const { stderr, saw } = await againstFakeSite('vanish', 60_000)
    expect(saw.filter((line) => line === 'refused').length).toBeGreaterThan(1)
    expect(stderr).toContain('Reconnecting…')
    expect(stderr).not.toContain('didn’t take Claude Code’s reply')
})

// 44.24 — A REPLY THAT NEVER COMES IS A FAILED TOOL CALL once the deadline passes. THE REVERT: drop
// the `deadline` timer; the call waits for good, and the bridge outlives the wait here.
test('a tool call the site never replies to fails at the deadline — 44.24', async () => {
    const { exitCode } = await againstFakeSite('silent', 300)
    expect(exitCode).toBe(0)
    expect(await recordedReply()).toEqual({
        jsonrpc: '2.0',
        id: 1,
        result: {
            content: [
                {
                    type: 'text',
                    text: expect.stringContaining('no reply within 300 ms'),
                },
            ],
            isError: true,
        },
    })
})

// 44.84 — A PROMPT THE PAGE NEVER ANSWERS IS DENIED once the deadline passes, by the bridge's own server,
// which lists the one tool it is asked through. THE REVERT: answer an unanswered prompt as a failed
// call, and the reply carries `isError` and no `deny`.
test('a permission prompt the site never answers is denied at the deadline — 44.81, 44.84', async () => {
    const { exitCode } = await againstFakeSite('unpermitted', 300)
    expect(exitCode).toBe(0)
    const { listed, reply } = (await Bun.file(RECORD).json()) as {
        listed: { result: { tools: { name: string }[] } }
        reply: { result: { content: { text: string }[]; isError?: boolean } }
    }
    expect(listed.result.tools.map((tool) => tool.name)).toEqual(['ask'])
    expect(reply.result.isError).toBeUndefined()
    expect(JSON.parse(reply.result.content[0]?.text as string)).toEqual({
        behavior: 'deny',
        message: expect.stringContaining('no reply within 300 ms'),
    })
})

// 44.25 — A DROPPED STREAM IS REDIALED with the pairing's token. THE REVERT: end where the stream ends
// (`redial` answering `undefined`); the site never sees the redial.
test('a bridge redials a dropped stream with its token — 44.25', async () => {
    const { exitCode, stderr, saw } = await againstFakeSite('drop', 60_000)
    expect(exitCode).toBe(0)
    expect(saw).toContain('resumed Bearer token-1')
    expect(stderr).toContain('Reconnected')
})

// 44.25 — A REDIAL NOTHING ANSWERS IS GIVEN UP FOR THE NEXT. THE REVERT: drop the `hung` timer; the first
// redial waits for good, and the bridge outlives the 15-second wait here.
test('a bridge gives up a redial nothing answers — 44.25', async () => {
    const { exitCode, saw } = await againstFakeSite('hang', 60_000, 300)
    expect(exitCode).toBe(0)
    expect(saw.filter((line) => line.startsWith('resumed'))).toHaveLength(2)
})

// 44.27 — A STREAM THAT GOES SILENT WITHOUT ENDING IS REDIALED once the silence passes the bound: the
// site says `paired` and then nothing, holding the connection open. THE REVERT: drop the `silence`
// timer; the bridge reads the open stream for good and outlives the 15-second wait here.
test('a bridge redials a stream gone silent — 44.27', async () => {
    const { exitCode, stderr, saw } = await againstFakeSite('mute', 60_000, 500)
    expect(exitCode).toBe(0)
    expect(saw).toContain('resumed Bearer token-1')
    expect(stderr).toContain('Reconnected')
})

// 16.57 — A PAIRING'S STREAM CARRIES A COMMENT WHILE A READ HAS WAITED A HEARTBEAT on it, answered
// through `App.fetch`, which beats every event stream. THE REVERT: return `stamp(answered)` bare in
// `createApp`'s `fetch`; the read past the heartbeat waits for good.
test('a pairing stream beats while it is quiet — 16.57', async () => {
    await using app = await inMemoryApp({})
    jest.useFakeTimers()
    try {
        const { code } = mintCode('heartbeat', JSON.stringify(null))
        const answer = await app.fetch(
            new Request(`http://site${BRIDGE_ADDRESS}?code=${code}`),
        )
        const reader = (answer.body as ReadableStream<Uint8Array>).getReader()
        const decoder = new TextDecoder()
        let read = ''
        while (!read.includes('"paired"'))
            read += decoder.decode((await reader.read()).value)
        const waiting = reader.read().then((next) => decoder.decode(next.value))
        await Promise.resolve()
        jest.advanceTimersByTime(HEARTBEAT_MILLISECONDS)
        const beat = await Promise.race([
            waiting,
            new Promise<string>((done) => setImmediate(() => done('nothing'))),
        ])
        expect(beat).toBe(':\n\n')
        await reader.cancel()
    } finally {
        jest.useRealTimers()
    }
})

/** The `data:` frames an event stream carries, parsed, as they land. */
async function* framesOf(
    answer: Response,
): AsyncGenerator<{ type: string; token?: string }> {
    let buffered = ''
    for await (const chunk of answer.body as ReadableStream<Uint8Array>) {
        buffered += new TextDecoder().decode(chunk)
        let newline = buffered.indexOf('\n')
        while (newline !== -1) {
            const line = buffered.slice(0, newline)
            buffered = buffered.slice(newline + 1)
            if (line.startsWith('data: '))
                yield JSON.parse(line.slice('data: '.length))
            newline = buffered.indexOf('\n')
        }
    }
}

// 44.26 — A PAIRING OUTLIVES ITS DROPPED STREAM, and the turn asked meanwhile is sent once the stream
// is resumed by its token. THE REVERT: drop the bridge on the stream's abort, as `pair` did; the ask
// is refused 409 and the resume 401.
test('a dropped pairing is held, and resumed by its token with what it missed — 44.26', async () => {
    const pairing = framesOf(
        await Bun.fetch(
            `${base}${BRIDGE_ADDRESS}?code=${await pairingCode('six')}`,
        ),
    )
    const first = (await pairing.next()).value
    expect(first?.type).toBe('paired')
    // The stream dropped: its body canceled, which closes the connection.
    await pairing.return(undefined)
    await Bun.sleep(200)
    // Answered once the turn says something, which is only once a bridge has it.
    const asked = Bun.fetch(`${base}/ask`, {
        method: 'POST',
        headers: {
            ...asPage('six'),
            'content-type': 'application/json',
            accept: 'application/jsonl',
        },
        body: JSON.stringify({
            via: 'code',
            messages: [{ role: 'user', content: 'hang' }],
        }),
    })
    const resumed = await Bun.fetch(`${base}${BRIDGE_ADDRESS}`, {
        headers: { authorization: `Bearer ${first?.token}` },
    })
    expect(resumed.status).toBe(200)
    const frames = framesOf(resumed)
    const turn = (await frames.next()).value as { type: string; id: string }
    expect(turn.type).toBe('turn')
    // The turn ended as a bridge would end it, so the ask answers.
    await Bun.fetch(`${base}${BRIDGE_ADDRESS}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${first?.token}` },
        body: JSON.stringify({ type: 'fail', turn: turn.id, message: 'done' }),
    })
    await (await asked).text()
    await frames.return(undefined)
})

// The bridge spells the site's resume window out rather than importing it, so this holds the two to
// one length — apart, a bridge gives up on a pairing the site still holds, or dials one it dropped.
test('the bridge redials for as long as the site holds a pairing', () => {
    expect(BRIDGE_RESUME_MILLISECONDS).toBe(RESUME_MILLISECONDS)
})

// A stream that dies without a FIN is noticed here at the first heartbeat that fails to write, and by
// the bridge only once its silence passes, so the hold has to outlast the gap between the two or the
// redial lands on a pairing already dropped. THE REVERT: a 30 second hold, which the gap equals.
test('the site holds a silent drop past the bridge noticing it — 44.26, 44.27', () => {
    expect(RESUME_MILLISECONDS).toBeGreaterThan(
        SILENCE_MILLISECONDS - HEARTBEAT_MILLISECONDS,
    )
})

// Spelled out for the same reason: apart, a bridge takes a quiet stream for a dropped one, or waits
// on a dead one longer than the bound says.
test('the bridge bounds silence by the heartbeat the site sends', () => {
    expect(BRIDGE_HEARTBEAT_MILLISECONDS).toBe(HEARTBEAT_MILLISECONDS)
})

// 44.141-44.149 — THE ON-DEVICE MODEL AS AN AGENT, over a program scripted in its place: who may ask it,
// what it is handed, and that nothing of the app's changes until the page says so.
// `onDevice.native.test.ts` asks the real one.

import { afterAll, beforeAll, beforeEach, expect, jest, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises' // bun exposes no temporary directory or removal of its own

import { spawned } from '@abide/harness/gate'

import { agent } from '#server/agent.ts'
import { assistant } from '#server/assistant.ts'
import { addDerived } from '#server/config.ts'
import type { App } from '#server/createApp.ts'
import { holdWindowCredential } from '#server/nativeWindow.ts'
import { ON_DEVICE_HELPER, usesOnDevice } from '#server/onDeviceHelper.ts'
import type {
    AssistantEvent,
    AssistantMessage,
} from '#shared/AssistantEvent.ts'
import { rpc } from '#shared/rpc.ts'

import { inMemoryApp } from './inMemoryApp.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const FAKE = Bun.fileURLToPath(
    new URL('./fixtures/onDevice/fakeModel.ts', import.meta.url),
)
const WINDOW = 'abide-native-credential=window-secret'

let changed = 0
const find = rpc(() => 'found it', { description: 'Finds a title.' })
const mark = rpc.POST(
    () => {
        changed++
        return 'marked it'
    },
    { description: 'Marks a title watched.' },
)
const other = rpc(() => 'other', { description: 'Not picked.' })
const hidden = rpc(() => 'hidden', { publish: { mcp: false } })

type Asked = {
    messages: AssistantMessage[]
    maxTurns?: number
    picks?: 'hidden'
}
const ask = rpc.POST(
    async function* ({ messages, maxTurns, picks }: Asked) {
        yield* assistant(
            messages,
            agent.onDevice({
                systemPrompt: 'Be brief.',
                tools: picks === 'hidden' ? [hidden] : [find, mark],
            }),
            { tools: true, maxTurns },
        )
    },
    { publish: { mcp: false } },
)
const permit = rpc.POST(
    ({ id, allow }: { id: string; allow: boolean }) =>
        agent.onDevice.permit(id, allow),
    { publish: { mcp: false } },
)

let app: App
let directory: string

beforeAll(async () => {
    directory = await mkdtemp(`${Bun.env.TMPDIR ?? '/tmp'}/abide-on-device-`)
    await spawned(['ln', '-s', FAKE, `${directory}/${ON_DEVICE_HELPER}`])
    addDerived({ ABIDE_LIBRARY_DIR: directory })
    holdWindowCredential('window-secret')
    app = await inMemoryApp({
        'titles/find.rpc.ts': { default: find },
        'titles/mark.rpc.ts': { default: mark },
        'titles/other.rpc.ts': { default: other },
        'titles/hidden.rpc.ts': { default: hidden },
        'ask.rpc.ts': { default: ask },
        'permit.rpc.ts': { default: permit },
    })
})
beforeEach(() => {
    changed = 0
})
afterAll(async () => {
    holdWindowCredential('')
    await app[Symbol.asyncDispose]()
    await rm(directory, { recursive: true, force: true })
    removeTemporaryModules()
})

function post(path: string, body: unknown, cookie = WINDOW): Promise<Response> {
    return app.fetch(
        new Request(`http://app.test/${path}`, {
            method: 'POST',
            headers: {
                cookie,
                'content-type': 'application/json',
                accept: 'application/jsonl',
            },
            body: JSON.stringify(body),
        }),
    )
}

const words = (content: string): AssistantMessage[] => [
    { role: 'user', content },
]

/** The events `answer` streams, `prompted` run at each permission prompt. */
async function eventsOf(
    answer: Response,
    prompted?: (id: string) => Promise<void>,
): Promise<AssistantEvent[]> {
    const events: AssistantEvent[] = []
    let buffered = ''
    const decoder = new TextDecoder()
    for await (const chunk of answer.body as ReadableStream<Uint8Array>) {
        buffered += decoder.decode(chunk, { stream: true })
        const lines = buffered.split('\n')
        buffered = lines.pop() as string
        for (const line of lines) {
            if (line === '') continue
            const event = JSON.parse(line) as AssistantEvent
            events.push(event)
            if (event.type === 'permission') await prompted?.(event.id)
        }
    }
    return events
}

/** What the scripted model says it was handed. */
function handed(events: AssistantEvent[]): {
    instructions: string
    tools: { name: string }[]
    history: unknown[]
    prompt: string
    answered: string
} {
    let said = ''
    for (const event of events)
        if (
            event.type === 'content_block_delta' &&
            event.delta.type === 'text_delta'
        )
            said += event.delta.text
    return JSON.parse(said)
}

// THE REVERT: drop the `fromNativeWindow` check, and the stranger is answered 200.
test('only the native app’s window is answered — 44.142', async () => {
    expect((await post('ask', { messages: words('hello') }, '')).status).toBe(
        409,
    )
    const answer = await post('ask', { messages: words('hello') })
    expect(answer.status).toBe(200)
    expect((await eventsOf(answer)).at(-1)).toEqual({ type: 'message_stop' })
})

// THE REVERT: hand it `tools.list`, and `other` is among them.
test('the model is handed the tools the app picked and no other — 44.143', async () => {
    const { instructions, tools } = handed(
        await eventsOf(await post('ask', { messages: words('hello') })),
    )
    expect(instructions).toBe('Be brief.')
    expect(tools.map(({ name }) => name)).toEqual([
        'get_titles_find',
        'post_titles_mark',
    ])
    expect(
        (await post('ask', { messages: words('hello'), picks: 'hidden' }))
            .status,
    ).toBe(500)
})

// THE REVERT: call the tool without waiting, and `changed` is 1 while the prompt stands.
test('a call that may change something runs only once the page allows it — 44.145, 44.146', async () => {
    const statuses: number[] = []
    const allowed = await eventsOf(
        await post('ask', { messages: words('mark') }),
        async (id) => {
            expect(changed).toBe(0)
            const answering = { id, allow: true }
            statuses.push((await post('permit', answering, '')).status)
            statuses.push((await post('permit', answering)).status)
            statuses.push((await post('permit', answering)).status)
        },
    )
    expect(statuses).toEqual([404, 204, 404])
    expect(changed).toBe(1)
    expect(allowed.find((event) => event.type === 'permission')).toMatchObject({
        name: 'post_titles_mark',
        input: {},
    })
    expect(handed(allowed).answered).toContain('marked it')

    const denied = await eventsOf(
        await post('ask', { messages: words('mark') }),
        async (id) => {
            await post('permit', { id, allow: false })
        },
    )
    expect(changed).toBe(1)
    expect(denied.find((event) => event.type === 'tool_result')).toMatchObject({
        is_error: true,
    })
    expect(handed(denied).answered).toContain('did not allow')
})

// THE REVERT: ask for every call, and a `permission` event stands among them.
test('a call that only reads runs without asking — 44.145', async () => {
    const events = await eventsOf(
        await post('ask', { messages: words('find') }),
    )
    expect(events.some((event) => event.type === 'permission')).toBe(false)
    expect(handed(events).answered).toContain('found it')
    expect(events.map((event) => event.type)).toEqual([
        'message_start',
        'content_block_start',
        'content_block_delta',
        'content_block_stop',
        'message_delta',
        'message_stop',
        'tool_result',
        'message_start',
        'content_block_start',
        'content_block_delta',
        'content_block_stop',
        'message_delta',
        'message_stop',
    ])
})

test('a prompt nobody answers is denied after 120 seconds — 44.146', async () => {
    jest.useFakeTimers()
    try {
        const events = await eventsOf(
            await post('ask', { messages: words('mark') }),
            async () => {
                jest.advanceTimersByTime(120_000)
            },
        )
        expect(changed).toBe(0)
        expect(handed(events).answered).toContain('did not allow')
    } finally {
        jest.useRealTimers()
    }
})

test('the last run’s call is left unanswered — 44.11', async () => {
    const events = await eventsOf(
        await post('ask', { messages: words('find twice'), maxTurns: 2 }),
    )
    expect(events.filter((event) => event.type === 'tool_result').length).toBe(
        1,
    )
    expect(
        events.findLast((event) => event.type === 'message_delta'),
    ).toMatchObject({ delta: { stop_reason: 'tool_use' } })
})

test('earlier turns are handed over with their calls, and an image is refused — 44.144', async () => {
    const messages: AssistantMessage[] = [
        { role: 'user', content: 'first' },
        {
            role: 'assistant',
            content: [
                {
                    type: 'tool_use',
                    id: 't1',
                    name: 'get_titles_find',
                    input: { a: 1 },
                },
            ],
        },
        {
            role: 'user',
            content: [
                { type: 'tool_result', tool_use_id: 't1', content: 'id 7' },
            ],
        },
        { role: 'assistant', content: 'It is 7.' },
        { role: 'user', content: 'hello' },
    ]
    const { history, prompt } = handed(
        await eventsOf(await post('ask', { messages })),
    )
    expect(prompt).toBe('hello')
    expect(history).toEqual([
        { type: 'prompt', text: 'first' },
        { type: 'call', id: 't1', name: 'get_titles_find', input: '{"a":1}' },
        { type: 'result', id: 't1', name: 'get_titles_find', text: 'id 7' },
        { type: 'response', text: 'It is 7.' },
    ])
    const image = await post('ask', {
        messages: [
            {
                role: 'user',
                content: [
                    {
                        type: 'image',
                        source: {
                            type: 'base64',
                            media_type: 'image/png',
                            data: 'AA==',
                        },
                    },
                    { type: 'text', text: 'what is this?' },
                ],
            },
        ],
    })
    expect(image.status).toBe(400)
})

test('what the model cannot answer is refused by what stopped it — 44.147, 44.148', async () => {
    for (const [prompt, status] of [
        ['off', 409],
        ['full', 413],
        ['blocked', 422],
    ] as const) {
        const answer = await post('ask', { messages: words(prompt) })
        expect(answer.status).toBe(status)
        expect(await answer.text()).toContain(`it is ${prompt}`)
    }
})

test('a Mac build carries the program only where the app names agent.onDevice — 44.149', async () => {
    const asking = temporaryModule({
        'src/ask.rpc.ts': 'export default () => agent.onDevice()',
    })
    const testing = temporaryModule({
        'src/ask.rpc.ts': 'export default () => agent.bridge()',
        'src/ask.test.ts': 'agent.onDevice()',
        'src/index.abide':
            '<script server>\nconst here = 1\n</script>\n<p>agent.onDevice</p>',
    })
    expect(await usesOnDevice(asking)).toBe(true)
    expect(await usesOnDevice(testing)).toBe(false)
})

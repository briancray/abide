// 53.24-53.40, 53.47, 53.105-53.108, 53.110 — `chat`'s parts driven by hand: its stream, its composer,
// its attach and send paths, and the state it keeps apart from the conversation. Each `ask` here is a
// stream the test feeds, so no model and no markup is in it.

import { expect, test } from 'bun:test'

import { rpc } from '#server'
import { reactive, refuse } from '#shared'
import type {
    AssistantContent,
    AssistantEvent,
    AssistantMessage,
} from '#shared/AssistantEvent.ts'
import { assistantMessage } from '#shared/assistantMessage.ts'
import { chat, type ChatOptions, type ChatPermission } from '#shared/chat.ts'

import { bindPart } from './bindPart.ts'

// THE REVERT: mark the blocks `attach` made before writing `draft`, unchecked, and the block a refused
// draft never took is still read as attached once the app writes it as words — `attached` holds it.
test('a file whose blocks the draft refuses leaves them unmarked as attached — 49.19', async () => {
    const gate = { refusing: false }
    const draft = reactive<AssistantMessage>(
        { role: 'user', content: [] },
        {
            schema: {
                '~standard': {
                    version: 1,
                    vendor: 'test',
                    validate: (value: unknown) =>
                        gate.refusing
                            ? { issues: [{ message: 'no files now' }] }
                            : { value: value as AssistantMessage },
                },
            },
        },
    )
    const made: AssistantContent = { type: 'text', text: 'Item 1 notes' }
    const talk = chat({
        ask: async function* () {},
        draft,
        attach: async () => [made],
    })
    gate.refusing = true
    const picker = document.createElement('input')
    Object.defineProperty(picker, 'files', {
        value: [new File(['x'], 'notes.txt', { type: 'text/plain' })],
    })
    Object.defineProperty(picker, 'value', { writable: true, value: '' })
    picker.addEventListener(
        'change',
        talk.dropzone.input.onchange as EventListener,
    )
    picker.dispatchEvent(new Event('change'))
    await Bun.sleep(0)
    expect(draft.peek()?.content).toEqual([])
    gate.refusing = false
    draft.set({ role: 'user', content: [made] })
    expect(talk.attached).toEqual([])
})

// THE REVERT: send whatever clearing `draft` answered, and the refused send still asks — `asked`
// reads 1 and the message is in `messages`.
test('a send whose clearing the draft refuses sends nothing — 53.107, 49.19', async () => {
    const gate = { refusing: false }
    const draft = reactive<AssistantMessage>(
        {
            role: 'user',
            content: [{ type: 'text', text: 'Which item comes first?' }],
        },
        {
            schema: {
                '~standard': {
                    version: 1,
                    vendor: 'test',
                    validate: (value: unknown) =>
                        gate.refusing
                            ? { issues: [{ message: 'keep the draft' }] }
                            : { value: value as AssistantMessage },
                },
            },
        },
    )
    let asked = 0
    const talk = chat({
        ask: async function* () {
            asked += 1
        },
        draft,
    })
    gate.refusing = true
    talk.submit()
    await Bun.sleep(0)
    expect([asked, talk.messages.peek()?.length ?? 0]).toEqual([0, 0])
    expect(draft.peek()?.content).toEqual([
        { type: 'text', text: 'Which item comes first?' },
    ])
})

// 53.47 — `messages` ADOPTING A HANDLER'S CALL IS TAKEN AS IT IS, its `HttpError` and the handler's
// refusals among its failures, and while it is failed `failed` says why and nothing is sent.
// THE REVERT, of the type: type `messages` as `Reactive<AssistantMessage[]>` again, and `bun run
// typecheck` refuses `messages: conversation` (TS2322, `Failed<"HttpError", undefined>` is not
// assignable to type `never`). Of the behavior: drop `messages.error()` from `disabled` and `failed`,
// and `submit` throws from `messages.patch` — `NotLanded: memo({"id":"missing"}) has not landed`.
test('a conversation that failed to load says so in failed and sends nothing — 53.47', async () => {
    const getConversation = rpc(
        ({
            id,
        }: {
            id: string
        }): AssistantMessage[] | ReturnType<typeof refuse> =>
            id === 'missing' ? refuse(404, 'No such conversation.') : [],
    )
    const conversation = reactive(() => getConversation({ id: 'missing' }))
    let asked = 0
    const talk = chat({
        ask: async function* () {
            asked += 1
        },
        messages: conversation,
        draft: reactive<AssistantMessage>({
            role: 'user',
            content: [{ type: 'text', text: 'Which item comes first?' }],
        }),
    })
    await Promise.resolve(conversation).then(
        () => undefined,
        () => undefined,
    )
    talk.submit()
    await Bun.sleep(0)
    expect(`asked ${asked}, failed ${talk.failed}`).toBe(
        'asked 0, failed No such conversation.',
    )
})

// 53.34, 53.47 — A RETRY ASKS, so a chat that may not send keeps what it holds. THE REVERT: ask whatever
// `disabled` says in `retry`; the answer is dropped and asked for again, `asked 1, held 1`.
test('a retry while disabled asks nothing and drops nothing — 53.34, 53.46', async () => {
    let asked = 0
    const disabled = reactive(true)
    const messages = reactive<AssistantMessage[]>([
        { role: 'user', content: 'who?' },
        { role: 'assistant', content: 'Item 1' },
    ])
    const talk = chat({
        ask: async function* () {
            asked += 1
        },
        messages: messages as never,
        disabled: () => disabled.get(),
    })
    talk.message((messages.get() as AssistantMessage[])[1] as never, 1).retry()
    await Bun.sleep(2)
    expect(`asked ${asked}, held ${messages.get()?.length}`).toBe(
        'asked 0, held 2',
    )
    disabled.set(false)
    talk.message((messages.get() as AssistantMessage[])[1] as never, 1).retry()
    await Bun.sleep(2)
    expect(asked).toBe(1)
})

/** A stream the test writes to: what the chat was asked, and each event as the test pushes it. */
function fed() {
    const asked: AssistantMessage[][] = []
    const waiting: ((event: IteratorResult<AssistantEvent>) => void)[] = []
    const queued: IteratorResult<AssistantEvent>[] = []
    const settle = (result: IteratorResult<AssistantEvent>) => {
        const reader = waiting.shift()
        if (reader) reader(result)
        else queued.push(result)
    }
    const push = (event: AssistantEvent) =>
        settle({ value: event, done: false })
    return {
        asked,
        push,
        /** A run opening with `block`, as the Messages API starts one. */
        start: (block: AssistantContent = { type: 'text', text: '' }) => {
            push({
                type: 'message_start',
                message: {
                    id: 'msg_1',
                    type: 'message',
                    role: 'assistant',
                    model: 'claude-opus-5-5',
                    content: [],
                    stop_reason: null,
                    stop_sequence: null,
                    usage: { input_tokens: 0, output_tokens: 0 },
                },
            })
            push({
                type: 'content_block_start',
                index: 0,
                content_block: block,
            })
        },
        /** Words the open text block grows by. */
        say: (text: string) =>
            push({
                type: 'content_block_delta',
                index: 0,
                delta: { type: 'text_delta', text },
            }),
        /** Why the run ended, as its `message_delta` says. */
        stopped: (stop_reason: string) =>
            push({
                type: 'message_delta',
                delta: { stop_reason, stop_sequence: null },
                usage: { output_tokens: 0 },
            } as AssistantEvent),
        end: () => settle({ value: undefined, done: true }),
        ask(
            { messages }: { messages: AssistantMessage[] },
            options: { signal: AbortSignal },
        ): AsyncIterable<AssistantEvent> {
            asked.push(structuredClone(messages))
            return {
                [Symbol.asyncIterator]: () => ({
                    next: () =>
                        new Promise<IteratorResult<AssistantEvent>>(
                            (resolve, reject) => {
                                const result = queued.shift()
                                if (result) return resolve(result)
                                waiting.push(resolve)
                                options.signal.addEventListener('abort', () =>
                                    reject(new DOMException('aborted')),
                                )
                            },
                        ),
                }),
            }
        },
    }
}

/** What the person wrote, as `chat` sends it. */
const asking = (text: string): AssistantMessage => ({
    role: 'user',
    content: [{ type: 'text', text }],
})

/**
 * A `chat` with its input part on a textarea and its dropzone's host part heard by hand: what is
 * typed, Enter pressed, and files dropped, as a page's composer hands them over.
 */
function composed(options: ChatOptions) {
    const talk = chat(options)
    const field = document.createElement('textarea')
    field.addEventListener('input', talk.input.oninput as EventListener)
    field.addEventListener('keydown', talk.input.onkeydown as EventListener)
    return {
        talk,
        type(words: string) {
            field.value = words
            field.dispatchEvent(new Event('input'))
        },
        press(init: KeyboardEventInit = {}) {
            const event = new KeyboardEvent('keydown', {
                key: 'Enter',
                cancelable: true,
                ...init,
            })
            field.dispatchEvent(event)
            return event
        },
        /** Drops `files` on the composer, as a drag from the desktop would, and waits for each to be taken. */
        async dropped(files: File[]) {
            const drop = new DragEvent('drop', { cancelable: true })
            Object.defineProperty(drop, 'dataTransfer', {
                value: { types: ['Files'], files, items: [] },
            })
            talk.dropzone.host.ondrop(drop)
            await landed(talk)
        },
        /** Who is shown speaking, in order. */
        speakers: () =>
            talk.messages
                .get()
                .flatMap((message, index) =>
                    talk.message(message, index).shown
                        ? [talk.message(message, index).role]
                        : [],
                ),
    }
}

/** Waits for every file being taken to land. */
async function landed(talk: ReturnType<typeof chat>) {
    await Bun.sleep(0)
    while (talk.attaching) await Bun.sleep(1)
    await Bun.sleep(0)
}

/** Waits for the answer streaming to end. */
async function ended(talk: ReturnType<typeof chat>) {
    await Bun.sleep(0)
    while (talk.streaming) await Bun.sleep(1)
}

const png = (name: string) =>
    new File([new Uint8Array([137, 80, 78, 71])], name, { type: 'image/png' })

const PNG_BLOCK: AssistantContent = {
    type: 'image',
    source: { type: 'base64', media_type: 'image/png', data: 'iVBORw==' },
}

/** A `.txt` file taken as its words, every other file as `assistantMessage` makes it, an empty one refused. */
const attachText = async (file: File): Promise<AssistantContent[]> => {
    if (!file.name.endsWith('.txt'))
        return (await assistantMessage('user', [file])).content
    const words = (await file.text()).trim()
    if (words === '') throw new Error(`${file.name} is empty.`)
    return [{ type: 'text', text: `${file.name}:\n${words}` }]
}

// THE REVERT: drop the `isComposing` check from `hotkeyListener`, which `chat`'s input hears Enter
// through, and the Enter picking a word in an input method is taken as a send — `defaultPrevented`
// true where false is due.
test('Enter sends and empties the input; Shift+Enter and an input method composing do not — 53.33', () => {
    const stream = fed()
    const { talk, type, press, speakers } = composed({ ask: stream.ask })
    type('Which item comes first?')
    expect(press({ shiftKey: true }).defaultPrevented).toBe(false)
    expect(press({ isComposing: true }).defaultPrevented).toBe(false)
    expect(speakers()).toEqual([])
    expect(press().defaultPrevented).toBe(true)
    expect(speakers()).toEqual(['you'])
    expect(stream.asked).toEqual([[asking('Which item comes first?')]])
    expect(talk.input.value).toBe('')
    stream.end()
})

// THE REVERT: fold every event seen again per chunk in `chat` — a fresh `MessageAccumulator` handed
// the answer's events so far — and 50 chunks read their `type` 1,325 times where 100 is due.
test('a streamed answer reads each event once — 53.32', async () => {
    const stream = fed()
    const { talk, type, press } = composed({ ask: stream.ask })
    type('Which item comes first?')
    press()
    stream.start()
    let reads = 0
    const chunk = (text: string): AssistantEvent => {
        const event = { index: 0, delta: { type: 'text_delta', text } }
        Object.defineProperty(event, 'type', {
            get: () => {
                reads += 1
                return 'content_block_delta'
            },
        })
        return event as AssistantEvent
    }
    const CHUNKS = 50
    for (let at = 0; at < CHUNKS; at++) {
        stream.push(chunk(at === CHUNKS - 1 ? 'end.' : 'word '))
        await Bun.sleep(0)
    }
    // Once to route it and once to fold it.
    expect(reads).toBeLessThanOrEqual(2 * CHUNKS)
    stream.end()
    await ended(talk)
    expect(talk.messages.get()[1]?.content).toEqual([
        { type: 'text', text: `${'word '.repeat(CHUNKS - 1)}end.` },
    ])
})

// THE REVERT: drop `asking?.abort()` from `chat`'s `stop` part, and the answer streams on — `streaming
// true, stop undefined` where `streaming false, stop stopped` is due.
test('stop ends the answer, keeps what arrived, and marks it as one that ends — 53.35, 53.29', async () => {
    const stream = fed()
    const { talk, type, press } = composed({ ask: stream.ask })
    type('Which item comes first?')
    press()
    stream.start()
    stream.say('Item 1,')
    await Bun.sleep(0)
    expect(talk.root['data-streaming']).toBe('')
    talk.stop.onclick()
    await Bun.sleep(0)
    expect(`streaming ${talk.streaming}, stop ${talk.stop_reason}`).toBe(
        'streaming false, stop stopped',
    )
    expect(talk.root['data-stop']).toBe('stopped')
    expect(talk.messages.get()[1]?.content).toEqual([
        { type: 'text', text: 'Item 1,' },
    ])
    expect(
        talk.messages
            .get()
            .map((message, index) => talk.message(message, index).ends),
    ).toEqual([false, true])
})

// THE REVERT: drop `allow` from what `answer` hands `permit` in `chat`, and the app hears an answer
// with no verdict — `{ id: "p1" }` where `{ id: "p1", allow: true }` is due.
test('a permission prompt is held waiting, and answered through permit — 53.26, 53.38', async () => {
    const stream = fed()
    const answers: { id: string; allow: boolean }[] = []
    const { talk, type, press } = composed({
        ask: stream.ask,
        permit: (answer) => {
            answers.push(answer)
        },
    })
    type('Run the tool.')
    press()
    stream.push({
        type: 'permission',
        id: 'p1',
        name: 'Bash',
        input: { command: 'ls' },
    })
    await Bun.sleep(0)
    const [prompt] = talk.permissions
    expect(talk.permission(prompt as ChatPermission).answer).toBe('waiting')
    talk.permission(prompt as ChatPermission).allow.onclick()
    expect(answers).toEqual([{ id: 'p1', allow: true }])
    const [answered] = talk.permissions
    expect(
        talk.permission(answered as ChatPermission).permission['data-answer'],
    ).toBe('allowed')
    stream.end()
    await ended(talk)
})

// THE REVERT: drop `answers` from what `answer` hands `permit`, and the app hears an answer with none.
// Drop `closed` from `reply`, and the second is heard too.
test('reply answers a question through permit, once — 53.116', async () => {
    const stream = fed()
    const heard: unknown[] = []
    const { talk, type, press } = composed({
        ask: stream.ask,
        permit: (answer) => {
            heard.push(answer)
        },
    })
    type('Plan it.')
    press()
    stream.push({
        type: 'permission',
        id: 'p1',
        name: 'AskUserQuestion',
        input: { questions: [{ question: 'Which day?' }] },
    })
    await Bun.sleep(0)
    const parts = () => talk.permission(talk.permissions[0] as ChatPermission)
    parts().reply({ 'Which day?': 'Monday' })
    parts().reply({ 'Which day?': 'Friday' })
    expect([heard, parts().answer]).toEqual([
        [{ id: 'p1', allow: true, answers: { 'Which day?': 'Monday' } }],
        'allowed',
    ])
    stream.end()
    await ended(talk)
})

// THE REVERT: drop `options.permit === undefined ||` from `chat`'s permission buttons, and a chat
// handed no `permit` offers buttons that answer nothing — `without permit: false, false` where
// `true, true` is due.
test('permission buttons are disabled without permit, and once the prompt is answered — 53.38', async () => {
    const prompted = async (
        permit?: (answer: { id: string; allow: boolean }) => void,
    ) => {
        const stream = fed()
        const { talk, type, press } = composed({ ask: stream.ask, permit })
        type('Run the tool.')
        press()
        stream.push({
            type: 'permission',
            id: 'p1',
            name: 'Bash',
            input: { command: 'ls' },
        })
        await Bun.sleep(0)
        const buttons = () => {
            const parts = talk.permission(talk.permissions[0] as ChatPermission)
            return [parts.allow.disabled, parts.deny.disabled]
        }
        return { stream, talk, buttons }
    }
    const without = await prompted()
    expect(`without permit: ${without.buttons().join(', ')}`).toBe(
        'without permit: true, true',
    )
    without.stream.end()
    const answers: { id: string; allow: boolean }[] = []
    const { stream, talk, buttons } = await prompted((answer) =>
        answers.push(answer),
    )
    expect(buttons()).toEqual([false, false])
    talk.permission(talk.permissions[0] as ChatPermission).deny.onclick()
    expect([answers, buttons()]).toEqual([
        [{ id: 'p1', allow: false }],
        [true, true],
    ])
    stream.end()
    await ended(talk)
})

// THE REVERT: drop `failed: messageOf(error)` from what `chat` sets as an answer throws, and the
// failure says nothing — `failed undefined` where its message is due.
test('an answer that fails says why, and the composer sends again — 53.36', async () => {
    let asked = 0
    const { talk, type, press } = composed({
        ask: () => {
            asked += 1
            return {
                [Symbol.asyncIterator]: () => ({
                    next: () =>
                        Promise.reject(new Error('The service is offline.')),
                }),
            }
        },
    })
    type('Which item comes first?')
    press()
    await ended(talk)
    expect(`failed ${talk.failed}`).toBe('failed The service is offline.')
    expect(talk.root['data-failed']).toBe('')
    type('And after it?')
    expect(talk.send.disabled).toBe(false)
    press()
    expect(asked).toBe(2)
    await ended(talk)
})

// THE REVERT: hand the composer's `dropzone` an image's accept alone in `chat`, and the PDF is turned
// away — no attachment, and the question goes without it.
test('an image and a PDF dropped on the composer go with the next question — 53.37, 53.39', async () => {
    const stream = fed()
    const { talk, type, press, dropped } = composed({ ask: stream.ask })
    await dropped([
        png('item.png'),
        new File(['%PDF'], 'item.pdf', { type: 'application/pdf' }),
    ])
    expect(talk.attached.map((block) => block.type)).toEqual([
        'image',
        'document',
    ])
    type('What do these show?')
    press()
    expect(stream.asked[0]?.[0]?.content).toEqual([
        PNG_BLOCK,
        {
            type: 'document',
            source: {
                type: 'base64',
                media_type: 'application/pdf',
                data: btoa('%PDF'),
            },
            title: 'item.pdf',
        },
        { type: 'text', text: 'What do these show?' },
    ])
    expect(talk.attached).toEqual([])
    stream.end()
    await ended(talk)
})

// 49.18 — THE DROPZONE'S PARTS ARE HANDED BACK AS ITS OWN: the picker is `dropzone`'s `input`. THE
// REVERT: hand back as `talk.dropzone` the parts of a second `dropzone` that `chat` never hears, and
// the pick is never taken — `[]` where the image is due.
test('a file picked through the dropzone input goes with the next question — 53.39', async () => {
    const stream = fed()
    const { talk, type, press } = composed({ ask: stream.ask })
    const picker = document.createElement('input')
    Object.defineProperty(picker, 'files', { value: [png('item.png')] })
    Object.defineProperty(picker, 'value', { writable: true, value: '' })
    picker.addEventListener(
        'change',
        talk.dropzone.input.onchange as EventListener,
    )
    picker.dispatchEvent(new Event('change'))
    await landed(talk)
    expect(talk.attached).toEqual([PNG_BLOCK])
    type('What does this show?')
    press()
    expect(stream.asked[0]?.[0]?.content).toEqual([
        PNG_BLOCK,
        { type: 'text', text: 'What does this show?' },
    ])
    stream.end()
    await ended(talk)
})

// THE DRAFT IS THE USER MESSAGE, in order: a file attached while typing goes after the words, and
// typing on rewrites the words where they stand. THE REVERT: write the input's words after every
// other block in `chat`'s `write`, and the image is sent ahead of the question.
test('a file attached while typing goes after the words, and typing on keeps it there — 53.105, 53.106', async () => {
    const stream = fed()
    const { talk, type, press, dropped } = composed({ ask: stream.ask })
    type('What does')
    await dropped([png('item.png')])
    type('What does this show?')
    expect(talk.input.value).toBe('What does this show?')
    press()
    expect(stream.asked[0]?.[0]?.content).toEqual([
        { type: 'text', text: 'What does this show?' },
        PNG_BLOCK,
    ])
    stream.end()
    await ended(talk)
})

// A FILE IS TAKEN AS THE BLOCKS `attach` ANSWERS: a text file as words, which the input leaves alone.
// THE REVERT: drop `fromFiles` from `chat`'s `typed`, and the file's words land in the input.
test('a file attach answers as words is attached apart from what is typed — 53.37, 53.105', async () => {
    const stream = fed()
    const { talk, type, press, dropped } = composed({
        ask: stream.ask,
        attach: attachText,
    })
    await dropped([new File(['Item 1'], 'notes.txt', { type: 'text/plain' })])
    expect(talk.input.value).toBe('')
    expect(talk.attached).toHaveLength(1)
    type('Which item does it name?')
    press()
    expect(stream.asked[0]?.[0]?.content).toEqual([
        { type: 'text', text: 'notes.txt:\nItem 1' },
        { type: 'text', text: 'Which item does it name?' },
    ])
    stream.end()
    await ended(talk)
})

// 53.38 — A PROMPT WHOSE ANSWER WAS NOT HEARD IS WAITING AGAIN. THE REVERT: leave the answer in
// place where `permit` rejects; the buttons stay disabled on a prompt nobody heard answered —
// `denied, true, true` where `waiting, false, false` is due.
test('a permission answer permit refuses leaves the prompt waiting to be answered again — 53.38', async () => {
    const stream = fed()
    const { talk, type, press } = composed({
        ask: stream.ask,
        permit: async () => {
            throw new Error('the server is down')
        },
    })
    type('Run the tool.')
    press()
    stream.push({
        type: 'permission',
        id: 'p1',
        name: 'Bash',
        input: { command: 'ls' },
    })
    await Bun.sleep(0)
    const parts = () => talk.permission(talk.permissions[0] as ChatPermission)
    // `onclick` is typed as a handler, and answers the promise `permit` settles.
    const refused = await (
        parts().deny.onclick() as unknown as Promise<void>
    ).catch((thrown: Error) => thrown.message)
    const now = parts()
    expect(
        `${refused}: ${now.answer}, ${now.allow.disabled}, ${now.deny.disabled}`,
    ).toBe('the server is down: waiting, false, false')
    stream.end()
    await ended(talk)
})

// A FILE TURNED AWAY, AND ONE `attach` THREW ON, ARE NAMED and never sent. THE REVERT: swallow what
// `attach` throws in `chat`'s `take`, and only the archive is named — `["archive.zip"]`.
test('a file turned away, or one attach throws on, is rejected and never attached — 53.37', async () => {
    const turnedAway: string[] = []
    const { talk, dropped } = composed({
        ask: fed().ask,
        attach: attachText,
        onreject: (files) => {
            for (const file of files) turnedAway.push(file.name)
        },
    })
    await dropped([
        new File(['PK'], 'archive.zip', { type: 'application/zip' }),
        new File([' '], 'empty.txt', { type: 'text/plain' }),
    ])
    expect(talk.rejected.map((file) => file.name)).toEqual([
        'archive.zip',
        'empty.txt',
    ])
    expect(turnedAway).toEqual(['archive.zip', 'empty.txt'])
    expect(talk.attached).toEqual([])
})

// A SEND WAITS ON A FILE STILL BEING TAKEN, and goes with it once it lands. THE REVERT: drop the
// `converting` check from `chat`'s `submit`, and the question goes without the image.
test('a question sent while a file is still being taken waits for it — 53.108', async () => {
    const stream = fed()
    let land: () => void = () => {}
    const loading = new Promise<void>((resolve) => {
        land = resolve
    })
    const { talk, type, press, dropped } = composed({
        ask: stream.ask,
        attach: async () => {
            await loading
            return [PNG_BLOCK]
        },
    })
    type('What does this show?')
    const dropping = dropped([png('item.png')])
    await Bun.sleep(0)
    expect([talk.attaching, talk.composer['data-attaching']]).toEqual([
        true,
        '',
    ])
    press()
    expect(stream.asked).toEqual([])
    land()
    await dropping
    expect(stream.asked[0]?.[0]?.content).toEqual([
        { type: 'text', text: 'What does this show?' },
        PNG_BLOCK,
    ])
    stream.end()
    await ended(talk)
})

// A QUESTION PUT BACK IS THE DRAFT: its words in the input, what `attach` made of its file attached
// apart from them, and sent as it was. THE REVERT: send a copy of each block in `chat`'s `submit`, and
// the file's block put back is no longer one `attach` made — its words land in the input.
test('a question whose answer failed, put back into draft, keeps its file apart from its words — 53.105', async () => {
    const asked: AssistantMessage[][] = []
    const { talk, type, press, dropped, speakers } = composed({
        ask: ({ messages }) => {
            asked.push(structuredClone(messages))
            return {
                [Symbol.asyncIterator]: () => ({
                    next: () =>
                        asked.length === 1
                            ? Promise.reject(
                                  new Error('The service is offline.'),
                              )
                            : Promise.resolve({
                                  value: undefined,
                                  done: true as const,
                              }),
                }),
            }
        },
        attach: attachText,
    })
    await dropped([new File(['Item 1'], 'notes.txt', { type: 'text/plain' })])
    type('Which item does it name?')
    press()
    await ended(talk)
    // As an app puts it back: the question out of the conversation, and into the draft.
    const question = talk.messages.get().at(-1) as AssistantMessage
    talk.messages.set(talk.messages.get().slice(0, -1))
    talk.draft.set(question)
    expect(speakers()).toEqual([])
    expect(talk.input.value).toBe('Which item does it name?')
    expect(talk.attached).toHaveLength(1)
    press()
    await ended(talk)
    expect(asked[1]).toEqual(asked[0])
})

// THE REVERT: refuse a send while an answer streams in `chat`'s `submit`, and the follow-up is lost —
// `pending undefined`.
test('a question sent while an answer streams is queued, and asked once the answer ends — 53.34, 53.31', async () => {
    const stream = fed()
    const { talk, type, press, speakers } = composed({ ask: stream.ask })
    type('Which item comes first?')
    press()
    type('And after it?')
    press()
    expect(speakers()).toEqual(['you'])
    expect(talk.pending).toEqual([{ type: 'text', text: 'And after it?' }])
    stream.start()
    stream.say('Item 1.')
    stream.end()
    // The answer ends, and the queued question is asked at once.
    while (stream.asked.length < 2) await Bun.sleep(1)
    expect(speakers()).toEqual(['you', 'assistant', 'you'])
    expect(stream.asked[1]?.at(-1)).toEqual(asking('And after it?'))
    expect(talk.pending).toBeUndefined()
    stream.end()
    await ended(talk)
})

// THE REVERT: make `chat`'s `cancel` part do nothing, and the question stays queued — `pending` holds
// it where `undefined` is due — to be asked once the answer ends.
test('a queued question cancelled is never asked — 53.34', async () => {
    const stream = fed()
    const { talk, type, press, speakers } = composed({ ask: stream.ask })
    type('Which item comes first?')
    press()
    type('And after it?')
    press()
    talk.cancel.onclick()
    expect(talk.pending).toBeUndefined()
    stream.end()
    await ended(talk)
    expect(speakers()).toEqual(['you'])
    expect(`asked ${stream.asked.length}`).toBe('asked 1')
})

// THE REVERT: hold a conversation of the parts' own in `chat` whatever `messages` is handed, and the
// one handed in is neither shown nor grown — `[]` where two speakers are due.
test('a conversation handed in as messages is shown, asked about, and grown — 53.47', async () => {
    const stream = fed()
    const saved = reactive<AssistantMessage[]>([
        { role: 'user', content: 'Which item comes first?' },
        { role: 'assistant', content: 'Item 1.' },
    ])
    const { talk, type, press, speakers } = composed({
        ask: stream.ask,
        messages: saved,
    })
    expect(speakers()).toEqual(['you', 'assistant'])
    type('And after it?')
    press()
    expect(stream.asked[0]).toHaveLength(3)
    expect(saved.peek()).toHaveLength(3)
    stream.end()
    await ended(talk)
})

// A conversation with a tool call in it: words as a string, an answer that calls a tool between two
// runs of words, and the person's next turn carrying the call's result before their own words.
const CALLED: AssistantMessage[] = [
    { role: 'user', content: 'Which item comes first?' },
    {
        role: 'assistant',
        content: [
            { type: 'text', text: 'Searching.' },
            { type: 'tool_use', id: 'call_1', name: 'search', input: {} },
            { type: 'text', text: 'Item 1 comes first.' },
        ],
    },
    {
        role: 'user',
        content: [
            {
                type: 'tool_result',
                tool_use_id: 'call_1',
                content: [{ type: 'text', text: '{"hits":1}' }],
            },
            { type: 'text', text: 'And after it?' },
        ],
    },
    {
        role: 'user',
        content: [
            {
                type: 'tool_result',
                tool_use_id: 'call_1',
                content: [{ type: 'text', text: '{"hits":1}' }],
            },
        ],
    },
]

// THE REVERT: drop the `answersCall` check from `chat`'s message `blocks`, and the person's turn lists
// the call's result among its blocks — `["tool_result", "text"]` where `["text"]` is due.
test("a message's blocks show in order, words held as a string as one, and no tool_result among them — 53.24, 53.28", () => {
    const talk = chat({ ask: fed().ask, messages: reactive(CALLED) })
    expect(
        CALLED.map((message, index) =>
            talk.message(message, index).blocks.map((block) => block.type),
        ),
    ).toEqual([['text'], ['text', 'tool_use', 'text'], ['text'], []])
    // 53.28 — a turn holding only what the tool answered is not shown as the person's.
    expect(
        CALLED.map((message, index) => talk.message(message, index).shown),
    ).toEqual([true, true, true, false])
})

// Three web searches the API ran in one answer — one answered, one answered with an error, one still
// running — and a call to an MCP server that failed, each result in the model's own turn.
const SEARCHED: AssistantMessage[] = [
    { role: 'user', content: 'Which item comes first?' },
    {
        role: 'assistant',
        content: [
            {
                type: 'server_tool_use',
                id: 'srvtoolu_1',
                name: 'web_search',
                input: { query: 'item 1' },
            },
            {
                type: 'web_search_tool_result',
                tool_use_id: 'srvtoolu_1',
                content: [
                    {
                        type: 'web_search_result',
                        url: 'https://items.example/1',
                        title: 'Item 1',
                        encrypted_content: 'abc',
                    },
                ],
            },
            {
                type: 'server_tool_use',
                id: 'srvtoolu_2',
                name: 'web_search',
                input: { query: 'item 2' },
            },
            {
                type: 'web_search_tool_result',
                tool_use_id: 'srvtoolu_2',
                content: {
                    type: 'web_search_tool_result_error',
                    error_code: 'max_uses_exceeded',
                },
            },
            {
                type: 'mcp_tool_use',
                id: 'mcptoolu_1',
                name: 'lookup',
                server_name: 'items',
                input: { id: 1 },
            },
            {
                type: 'mcp_tool_result',
                tool_use_id: 'mcptoolu_1',
                is_error: true,
                content: [{ type: 'text', text: 'items is down' }],
            },
            {
                type: 'server_tool_use',
                id: 'srvtoolu_3',
                name: 'web_search',
                input: { query: 'item 3' },
            },
        ],
    },
]

// A SERVER TOOL'S CALL READS ITS STATUS FROM ITS RESULT, which the API writes into the model's own
// turn, and that result is shown through its call rather than as a block of its own. THE REVERTS: look
// for a call's result in user messages alone in `chat`'s `resultOf`, and every search reads `running`;
// read `failed` from `is_error` alone, and the search answered with an error reads `done`, and from
// `error_code` alone, and the MCP call that failed reads `done`; keep `tool_result` the only block
// `blocks` leaves out, and the answer lists every result among its blocks.
test('a web search reads as running until its result arrives, and failed where the result is an error — 53.24, 53.25', () => {
    const talk = chat({ ask: fed().ask, messages: reactive(SEARCHED) })
    const blocks = talk.message(SEARCHED[1] as AssistantMessage, 1).blocks
    expect(blocks.map((block) => block.type)).toEqual([
        'server_tool_use',
        'server_tool_use',
        'mcp_tool_use',
        'server_tool_use',
    ])
    expect(
        blocks.map(
            (block) =>
                talk.tool(block as Parameters<typeof talk.tool>[0]).status,
        ),
    ).toEqual(['done', 'failed', 'failed', 'running'])
})

// A CALL NOTHING ANSWERED IS LEFT OUT once the answer ends, a server tool's as an app's tool's: a
// search stopped while it ran would read `running` for good, and go back to the API with no result.
// THE REVERT: drop only an unanswered `tool_use` in `MessageAccumulator`'s `settle`, and the stopped
// search stays in the answer — `["text", "server_tool_use"]` where `["text"]` is due.
test('a web search stopped before its result arrives is left out of the answer — 53.28, 44.105', async () => {
    const stream = fed()
    const { talk, type, press } = composed({ ask: stream.ask })
    type('Which item comes first?')
    press()
    stream.start()
    stream.say('Searching.')
    stream.push({ type: 'content_block_stop', index: 0 })
    stream.push({
        type: 'content_block_start',
        index: 1,
        content_block: {
            type: 'server_tool_use',
            id: 'srvtoolu_1',
            name: 'web_search',
            input: {},
        },
    })
    await Bun.sleep(0)
    const answer = () => talk.messages.get()[1] as AssistantMessage
    const [, call] = talk.message(answer(), 1).blocks
    expect(talk.tool(call as Parameters<typeof talk.tool>[0]).status).toBe(
        'running',
    )
    talk.stop.onclick()
    await ended(talk)
    expect(talk.message(answer(), 1).blocks.map((block) => block.type)).toEqual(
        ['text'],
    )
})

// A THINKING BLOCK IS RUNNING UNTIL IT IS SIGNED, which the API does as the block ends. THE REVERT:
// read `done` in `chat`'s `thinking` part whatever the block holds, and the block reads `done` while
// the model is still thinking.
test('a thinking block reads as running until it is signed — 53.110', async () => {
    const stream = fed()
    const { talk, type, press } = composed({ ask: stream.ask })
    type('Which item comes first?')
    press()
    stream.start({ type: 'thinking', thinking: '', signature: '' })
    stream.push({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'thinking_delta', thinking: 'Item 1 is listed first.' },
    })
    await Bun.sleep(0)
    const status = () => {
        const [block] = talk.message(
            talk.messages.get()[1] as AssistantMessage,
            1,
        ).blocks
        return talk.thinking(block as Parameters<typeof talk.thinking>[0])
            .thinking['data-status']
    }
    expect(status()).toBe('running')
    stream.push({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'signature_delta', signature: 'sig' },
    })
    stream.push({ type: 'content_block_stop', index: 0 })
    await Bun.sleep(0)
    expect(status()).toBe('done')
    stream.end()
    await ended(talk)
})

// A REDACTED THINKING BLOCK IS DONE from the start: it carries its reasoning encrypted and is never
// signed. THE REVERT: read `running` in `chat`'s `thinking` part for any block with no `signature`,
// and the redacted block reads `running` for good.
test('a redacted thinking block reads as done — 53.110', () => {
    const talk = chat({ ask: fed().ask })
    expect(
        talk.thinking({ type: 'redacted_thinking', data: 'opaque' }).status,
    ).toBe('done')
})

// THE REVERT: keep the first `message_delta`'s `stop_reason` in `chat` — `stop = stop ??
// event.delta.stop_reason` — and the answer that called a tool and then ended reads `tool_use`.
test("stop_reason is the latest answer's last message_delta's — 53.27", async () => {
    const stream = fed()
    const { talk, type, press } = composed({ ask: stream.ask })
    type('Which item comes first?')
    press()
    stream.start()
    stream.say('Searching.')
    stream.stopped('tool_use')
    stream.stopped('end_turn')
    stream.end()
    await ended(talk)
    expect(`stop_reason: ${talk.stop_reason}`).toBe('stop_reason: end_turn')
    // The next answer starts from none, and ends with none where it carried no `message_delta`.
    type('And after it?')
    press()
    stream.start()
    stream.end()
    await ended(talk)
    expect(talk.stop_reason).toBeUndefined()
})

// THE REVERT: write the outcome onto the answer as it ends in `chat` — `messages.patch((all) => {
// Object.assign(all.at(-1) as object, { stop_reason: stop }) })` beside `outcome.set` — and the next
// question asks with an answer carrying `stop_reason`.
test("permissions, stop_reason and failed are the parts' own, never written to the messages — 53.30", async () => {
    const stream = fed()
    const { talk, type, press } = composed({
        ask: stream.ask,
        permit: () => {},
    })
    type('Run the tool.')
    press()
    stream.start()
    stream.say('Running.')
    stream.push({
        type: 'permission',
        id: 'p1',
        name: 'Bash',
        input: { command: 'ls' },
    })
    stream.stopped('end_turn')
    stream.end()
    await ended(talk)
    expect([talk.stop_reason, talk.permissions.length]).toEqual(['end_turn', 1])
    type('Thanks.')
    press()
    expect(
        (stream.asked[1] ?? []).map(
            (message) =>
                `${message.role}: ${Object.keys(message).sort().join(', ')}`,
        ),
    ).toEqual([
        'user: content, role',
        'assistant: content, role',
        'user: content, role',
    ])
    stream.end()
    await ended(talk)
})

// THE REVERT: drop `role: 'log'` from `chat`'s `transcript` part, and a screen reader is not told the
// answers as they arrive — `undefined` where `log` is due.
test('the transcript is a polite log, kept at its bottom by an autoscroll — 53.39, 53.40', async () => {
    const stream = fed()
    const { talk, type, press } = composed({ ask: stream.ask })
    expect([talk.transcript.role, talk.transcript['aria-live']]).toEqual([
        'log',
        'polite',
    ])
    const log = document.createElement('ol')
    document.body.append(log)
    // The emulator lays nothing out: the transcript is 100px tall and grows 40px a chunk.
    let height = 100
    Object.defineProperty(log, 'clientHeight', { get: () => 100 })
    Object.defineProperty(log, 'scrollHeight', { get: () => height })
    const unbind = bindPart(talk.autoscroll.host, log)
    const chunk = async (text: string) => {
        height += 40
        stream.say(text)
        log.append(document.createElement('li'))
        await Bun.sleep(0)
        await new Promise((done) => requestAnimationFrame(done))
    }
    type('Which item comes first?')
    press()
    stream.start()
    await chunk('Item 1, ')
    expect(log.scrollTop).toBe(height)
    log.scrollTop = 0
    log.dispatchEvent(new Event('scroll'))
    await chunk('then Item 2.')
    expect([log.scrollTop, talk.autoscroll.jump.hidden]).toEqual([0, false])
    unbind()
    log.remove()
    stream.end()
    await ended(talk)
})

// 16.81 TO 16.85 AND 46 — A CALL A BROWSER COULD NOT DELIVER, against a `fetch` that can be taken off
// the network: a `GET` settles to its stand-in and asks again once there is a network, a mutation is
// queued and sent in its turn, and `outbox` shows the line. What is gated is the SENDS — how many,
// in what order, under which key — as much as what each call settles to, because a queue that sent
// twice or out of order still settles every call to the right value.

import { afterAll, afterEach, expect, jest, spyOn, test } from 'bun:test'

import { busy, outbox } from '#shared'
import { reachOf } from '#shared/rpc.ts'
import { deliver, resetOutbox } from '#ui/outboxQueue.ts'
import { resetSocketWire } from '#ui/socketWire.ts'
import { wire } from '#ui/wire.ts'

import { elapse } from './elapse.ts'

type Sent = { method: string; path: string; key: string | null }

const sent: Sent[] = []
let network = true
// What the next send of a path is answered with, where it is not the default.
const answers = new Map<string, () => Response>()
const unstubbedSocket = globalThis.WebSocket
const unstubbedFetch = globalThis.fetch
globalThis.WebSocket = class {
    static OPEN = 1
    readyState = 0
    send(): void {}
    close(): void {}
} as unknown as typeof WebSocket
globalThis.fetch = (async (input: string, init?: RequestInit) => {
    const path = new URL(input, 'http://app.test').pathname
    sent.push({
        method: init?.method ?? 'GET',
        path,
        key: new Headers(init?.headers).get('idempotency-key'),
    })
    if (!network) throw new TypeError('Failed to fetch')
    const answer = answers.get(path)
    if (answer !== undefined) return answer()
    return Response.json({ from: 'server', path })
}) as unknown as typeof fetch
afterAll(() => {
    resetSocketWire()
    globalThis.WebSocket = unstubbedSocket
    globalThis.fetch = unstubbedFetch
})
afterEach(() => {
    jest.useRealTimers()
    resetOutbox()
    network = true
    answers.clear()
    sent.length = 0
})

/** Sends the line and waits for it to land. */
async function delivered(): Promise<void> {
    deliver()
    await Bun.sleep(30)
}

type Call = PromiseLike<unknown> & {
    get(): unknown
    synced(): boolean
    error(): unknown
}
type Options = { offline?: (args: Record<string, unknown>) => unknown }
type Caller = (
    args: Record<string, unknown>,
    options?: Options,
) => Promise<unknown>

/** The value a call with these args reaches — what its `synced()` and `error()` are read off. */
const reach = (
    rpc: Caller,
    args: Record<string, unknown>,
    options?: Options,
): Call => reachOf(rpc, args, options) as Call

// 16.81, 16.85 — A `GET` WITH NO ANSWER SETTLES TO ITS STAND-IN, written here rather than produced,
// and asks the network again once it is back; the answer it then gets is the server's. THE REVERT:
// return `value` in place of `standIn(value)` in the wire's `stoodIn`; the stand-in reads synced.
test('a GET with no answer settles to its stand-in until the network answers — 16.81, 16.85', async () => {
    const getNote = wire('GET', '/rpc/getNote') as Caller
    network = false
    const note = reach(
        getNote,
        { id: '1' },
        { offline: () => ({ from: 'device' }) },
    )
    expect(await note).toEqual({ from: 'device' })
    expect(note.synced()).toBe(false)
    network = true
    await Bun.sleep(30)
    expect(note.get()).toEqual({ from: 'server', path: '/rpc/getNote' })
    expect(note.synced()).toBe(true)
})

// 16.81 — ASKED AGAIN ONCE, however many loads went unanswered offline: each one armed a reload of its
// own, and the network's return sent them all. Counted as sends, since every one settles the same.
// THE REVERT: drop the `armed` test from the wire's `whenOnline`; 3 sends against 1.
test('a GET loaded offline three times is asked again once when the browser is online — 16.81', async () => {
    const getNote = wire('GET', '/rpc/getNote') as Caller
    let onLine = false
    Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        get: () => onLine,
    })
    try {
        network = false
        const note = reach(
            getNote,
            { id: '3' },
            { offline: () => ({ from: 'device' }) },
        )
        await note
        for (let reload = 0; reload < 2; reload++) {
            ;(note as unknown as { refresh(): void }).refresh()
            await Bun.sleep(5)
        }
        network = true
        onLine = true
        sent.length = 0
        dispatchEvent(new Event('online'))
        await Bun.sleep(30)
        expect(sent.filter((each) => each.path === '/rpc/getNote').length).toBe(
            1,
        )
        expect(note.get()).toEqual({ from: 'server', path: '/rpc/getNote' })
    } finally {
        delete (navigator as { onLine?: boolean }).onLine
    }
})

// 16.142 — A SERVER THAT STAYS DOWN IS ASKED LESS AND LESS, where the browser still says it is online.
// Counted as sends in the 40 s after the first: at once, then 5, 10 and 20 s on. THE REVERT: time each
// by the floor alone, and 9 sends where 5 are due.
test('a GET whose server stays down is asked again on a doubling wait — 16.142', async () => {
    jest.useFakeTimers()
    const getNote = wire('GET', '/rpc/getNote') as Caller
    network = false
    reach(getNote, { id: '4' }, { offline: () => ({ from: 'device' }) })
    await elapse(40_000)
    expect(`sends: ${sent.length}`).toBe('sends: 5')
})

// 16.81 — A STAND-IN IS FOR A COPY HOLDING NOTHING: a refresh that gets no answer keeps what the copy
// was answered. THE REVERT: drop the `first` test from the wire's `settle`; the refresh trades the
// server's note for the default.
test('a refresh with no answer keeps what the copy holds — 16.81', async () => {
    const getNote = wire('GET', '/rpc/getNote') as Caller
    const note = reach(
        getNote,
        { id: '2' },
        { offline: () => ({ from: 'device' }) },
    )
    await note
    network = false
    ;(note as unknown as { refresh(): void }).refresh()
    await Bun.sleep(10)
    expect(note.get()).toEqual({ from: 'server', path: '/rpc/getNote' })
})

// 16.85 — A COPY THE WORKER KEPT IS NOT THE SERVER'S ANSWER, however it got here. THE REVERT: return
// `answered(answer)` for a kept answer in the wire's `settle`; the kept copy reads synced.
test('an answer the worker kept is not synced until the network answers — 16.85', async () => {
    const getNote = wire('GET', '/rpc/getNote') as Caller
    let kept = true
    answers.set('/rpc/getNote', () =>
        Response.json(
            { from: kept ? 'kept' : 'server' },
            kept
                ? { headers: { 'abide-kept': 'Mon, 26 Oct 2026 09:40:00 GMT' } }
                : {},
        ),
    )
    const note = reach(getNote, { id: '3' })
    expect(await note).toEqual({ from: 'kept' })
    expect(note.synced()).toBe(false)
    kept = false
    await Bun.sleep(30)
    expect(note.get()).toEqual({ from: 'server' })
    expect(note.synced()).toBe(true)
})

// 16.82, 46.7, 46.10 — A MUTATION WITH NO ANSWER IS QUEUED, settles to its stand-in, and is sent again
// under the key it was first sent with; delivered, it leaves the line and its value takes the
// server's answer. THE REVERT: drop the `enqueue` from the wire's `stoodIn`; the call is never sent
// again and `outbox()` stays empty.
test('a mutation with no answer is queued, sent again under its key, and lands its answer — 16.82, 46.7, 46.10', async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    network = false
    const added = reach(
        addNote,
        { text: 'a' },
        { offline: (args) => ({ from: 'device', ...args }) },
    )
    expect(await added).toEqual({ from: 'device', text: 'a' })
    await Bun.sleep(10)
    expect(added.synced()).toBe(false)
    expect(outbox().map((call) => call.method)).toEqual(['POST'])
    network = true
    await delivered()
    expect(added.get()).toEqual({ from: 'server', path: '/rpc/addNote' })
    expect(added.synced()).toBe(true)
    expect(outbox()).toEqual([])
    const keys = sent
        .filter((send) => send.path === '/rpc/addNote')
        .map((send) => send.key)
    expect(keys.length).toBe(2)
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBe(keys[0] as string)
})

// 16.83, 46.3 — BEHIND A CALL WAITING, A CALL WAITS ITS TURN: it is not sent past it, and the line goes
// out oldest first. THE REVERT: drop the `undelivered()` test from the wire's body; the second call
// is sent at once, ahead of the first.
test('a call queued behind another is not sent ahead of it — 16.83, 46.3', async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    const offline = { offline: () => ({ from: 'device' }) }
    network = false
    await addNote({ text: 'first' }, offline)
    await Bun.sleep(10)
    network = true
    sent.length = 0
    await addNote({ text: 'second' }, offline)
    await Bun.sleep(10)
    expect(sent.filter((send) => send.path === '/rpc/addNote')).toEqual([])
    expect(outbox().map((call) => call.args?.text)).toEqual(['first', 'second'])
    await delivered()
    expect(sent.filter((send) => send.path === '/rpc/addNote').length).toBe(2)
    expect(outbox()).toEqual([])
})

// 46.5 — A REFUSED CALL STAYS, SAYING WHY, AND THE LINE GOES ON: the server answered, so nothing after
// it is waiting on it. THE REVERT: `return` in place of `continue` after a refusal in `sendLines`; the
// second call is never sent.
test('a refused call stays with its error and does not hold back the next — 46.5', async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    const tagNote = wire('POST', '/rpc/tagNote') as Caller
    const offline = { offline: () => ({ from: 'device' }) }
    network = false
    const refusedCall = reach(addNote, { text: 'bad' }, offline)
    await refusedCall
    await Bun.sleep(10)
    await tagNote({ tag: 'x' }, offline)
    await Bun.sleep(10)
    network = true
    answers.set(
        '/rpc/addNote',
        () =>
            new Response(
                JSON.stringify({
                    type: 'Invalid',
                    title: 'Invalid',
                    status: 422,
                    detail: 'text is wrong',
                }),
                {
                    status: 422,
                    headers: { 'content-type': 'application/problem+json' },
                },
            ),
    )
    await delivered()
    const calls = outbox()
    expect(
        calls.map((call) => `${call.url} ${call.value.error()?.name}`),
    ).toEqual(['/rpc/addNote Invalid'])
    expect((refusedCall.error() as { name: string }).name).toBe('Invalid')
    // Queued behind the first (16.83), so sent once: as the line reached it.
    expect(sent.filter((send) => send.path === '/rpc/tagNote').length).toBe(1)
})

// 46.22 — A CALL COUNTS EVERY SEND, a refused one included: queued from a send with no answer (1),
// refused on the next (2), retried and refused again (3). THE REVERT: count only a send left with no
// answer or answered for now, as `sendLines` did; the call reads 1 throughout.
test("a call's attempts counts every send, refused ones included — 46.22", async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    const offline = { offline: () => ({ from: 'device' }) }
    network = false
    await addNote({ text: 'bad' }, offline)
    await Bun.sleep(10)
    expect(outbox().map((call) => call.attempts)).toEqual([1])
    network = true
    answers.set('/rpc/addNote', () => new Response(null, { status: 409 }))
    await delivered()
    expect(outbox().map((call) => call.attempts)).toEqual([2])
    for (const call of outbox()) call.retry()
    await Bun.sleep(30)
    expect(outbox().map((call) => call.attempts)).toEqual([3])
})

// 46.6, 46.12 — A CALL REFUSED 401 HOLDS THE LINE until whoever is signed in changes or the app asks
// again: what follows it was made by the same caller. THE REVERT: drop the `held = true` in
// `sendLines`; the second call is sent while the first stands refused.
test('a call refused 401 holds the line until retry — 46.6, 46.12', async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    const offline = { offline: () => ({ from: 'device' }) }
    network = false
    await addNote({ text: 'one' }, offline)
    await Bun.sleep(10)
    await addNote({ text: 'two' }, offline)
    await Bun.sleep(10)
    network = true
    let signedIn = false
    answers.set('/rpc/addNote', () =>
        signedIn
            ? Response.json({ ok: true })
            : new Response(null, { status: 401 }),
    )
    sent.length = 0
    const adds = (): number =>
        sent.filter((send) => send.path === '/rpc/addNote').length
    await delivered()
    expect(adds()).toBe(1)
    // The next reason to send — the network back, the page in view — sends nothing past it.
    await delivered()
    expect(adds()).toBe(1)
    signedIn = true
    for (const call of outbox(addNote as never)) call.retry()
    await Bun.sleep(30)
    expect(adds()).toBe(3)
    expect(outbox()).toEqual([])
})

// 46.4, 46.21 — A CALL REFUSED FOR NOW STAYS UNREFUSED AND IS SENT AGAIN, no sooner than the
// `retry-after` it was answered with. One call queued leaves the backoff's wait at two seconds, and
// the 429 names three. THE REVERTS: drop `TRANSIENT_STATUSES` from `sendLines`'s test; the 429 is a
// refusal 46.5 keeps — `HttpError` where `undefined` is due. Drop `answer.retryAt` from its
// `backoff.later`; the call is sent again at two seconds — 2 sends where 1 is due.
test('a call refused 429 waits out its retry-after and is sent again — 46.4, 46.21', async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    network = false
    const added = reach(
        addNote,
        { text: 'a' },
        { offline: () => ({ from: 'device' }) },
    )
    await added
    await Bun.sleep(10)
    network = true
    answers.set(
        '/rpc/addNote',
        () =>
            new Response(null, {
                status: 429,
                headers: { 'retry-after': '3' },
            }),
    )
    sent.length = 0
    const adds = (): number =>
        sent.filter((send) => send.path === '/rpc/addNote').length
    jest.useFakeTimers()
    deliver()
    await elapse(50)
    expect(adds()).toBe(1)
    expect(added.error()).toBe(undefined)
    expect(outbox().length).toBe(1)
    answers.clear()
    await elapse(2_900)
    expect(adds()).toBe(1)
    await elapse(200)
    expect(adds()).toBe(2)
    expect(outbox()).toEqual([])
})

// 46.13 — A CALL CAN BE LET GO, and only that one. THE REVERT: keep every call in `discard`; the line
// still holds two.
test("a call's discard drops it alone — 46.13", async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    const offline = { offline: () => ({ from: 'device' }) }
    network = false
    await addNote({ text: 'one' }, offline)
    await Bun.sleep(10)
    await addNote({ text: 'two' }, offline)
    await Bun.sleep(10)
    const [first] = outbox()
    first?.discard()
    await Bun.sleep(10)
    expect(outbox().map((call) => call.args?.text)).toEqual(['two'])
})

// 46.13 — DISCARDED WHILE IT IS SENT IS DISCARDED. THE REVERT: `put` the call whatever the line holds;
// it is loaded and sent again, 2 sends where 1 is due.
test('a call discarded while its send is in flight is not kept again — 46.13', async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    network = false
    await addNote({ text: 'one' }, { offline: () => ({ from: 'device' }) })
    await Bun.sleep(10)
    network = true
    sent.length = 0
    const unstubbed = globalThis.fetch
    let release = (): void => {}
    globalThis.fetch = (async (input: string, init?: RequestInit) => {
        await new Promise<void>((done) => {
            release = done
        })
        return unstubbed(input, init)
    }) as unknown as typeof fetch
    answers.set('/rpc/addNote', () => new Response('', { status: 503 }))
    try {
        deliver()
        await Bun.sleep(10)
        outbox()[0]?.discard()
        await Bun.sleep(10)
        release()
        await Bun.sleep(10)
    } finally {
        globalThis.fetch = unstubbed
    }
    // The next call queued reads the line from where it is kept.
    answers.clear()
    network = false
    await addNote({ text: 'two' }, { offline: () => ({ from: 'device' }) })
    await Bun.sleep(10)
    network = true
    await delivered()
    const keys = new Set(sent.map((each) => each.key))
    const ones = sent.filter((each) => each.key === sent[0]?.key).length
    expect(`${keys.size} calls, the first sent ${ones}`).toBe(
        '2 calls, the first sent 1',
    )
})

// 46.11 — A QUEUED CALL SENT IS WORK IN FLIGHT, as a call made now is: a bare `busy` says so until it
// lands. THE REVERT: drop `OUTBOX_SENDING` from the bare `busy`; it reads false while the call is in
// flight.
test('a bare busy is true while the outbox sends a call — 46.11', async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    network = false
    await addNote({ text: 'one' }, { offline: () => ({ from: 'device' }) })
    await Bun.sleep(10)
    network = true
    let release = (): void => {}
    answers.set('/rpc/addNote', () => Response.json({ ok: true }))
    const unstubbed = globalThis.fetch
    globalThis.fetch = (async (input: string, init?: RequestInit) => {
        if (new URL(input, 'http://app.test').pathname === '/rpc/addNote')
            await new Promise<void>((done) => {
                release = done
            })
        return unstubbed(input, init)
    }) as unknown as typeof fetch
    try {
        deliver()
        await Bun.sleep(10)
        expect(busy()).toBe(true)
        release()
        await Bun.sleep(30)
        expect(busy()).toBe(false)
    } finally {
        globalThis.fetch = unstubbed
    }
})

// 46.1, 46.16 — `outbox` ANSWERS EVERY CALL, OR ONE HANDLER'S, narrowed by its args. THE REVERT: return
// the whole line from `outbox` whatever it is handed; `outbox(tagNote)` reads both calls.
test("outbox answers every call, or one handler's — 46.1, 46.16", async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller & {
        outbox(pattern?: Record<string, unknown>): { args: unknown }[]
    }
    const tagNote = wire('POST', '/rpc/tagNote') as Caller
    const offline = { offline: () => ({ from: 'device' }) }
    network = false
    await addNote({ text: 'a' }, offline)
    await Bun.sleep(10)
    await tagNote({ tag: 'x' }, offline)
    await Bun.sleep(10)
    expect(outbox().length).toBe(2)
    expect(
        outbox(tagNote as never as Parameters<typeof outbox>[0]).map(
            (call) => call.args,
        ),
    ).toEqual([{ tag: 'x' }])
    expect(addNote.outbox({ text: 'a' }).length).toBe(1)
    expect(addNote.outbox({ text: 'b' }).length).toBe(0)
})

// 46.17 — READING `outbox` SUBSCRIBES, as a probe does: a badge counting the calls waiting is told
// when one is queued and when it is delivered. THE REVERT: read the line with `LINE.peek()` in
// `outbox`; the count is read once, as 0, and never again.
test('a reader of outbox is woken as calls are queued and delivered — 46.17', async () => {
    const { flushSync, watch } = await import('#shared')
    const addNote = wire('POST', '/rpc/addNote') as Caller
    const counted: number[] = []
    const stop = watch(() => {
        counted.push(outbox().length)
    })
    network = false
    await addNote({ text: 'a' }, { offline: () => ({ from: 'device' }) })
    await Bun.sleep(10)
    flushSync()
    network = true
    await delivered()
    flushSync()
    stop()
    // The line is shown again as each send starts, so a count can repeat: what matters is it moved.
    const moves = counted.filter((count, at) => count !== counted[at - 1])
    expect(moves).toEqual([0, 1, 0])
})

// 46.18, 46.12 — A QUEUED CALL CARRIES THE VALUE ITS CALL SETTLED: the very one the page holds, its
// stand-in until the server answers, and its refusal as `error()`; a retry takes the refusal off, and
// the value is waiting again rather than refused. THE REVERT: drop the `value.set` in `retry`; the
// retried call still reads `Invalid` while it is waiting.
test("a queued call carries its call's value, refused and retried — 46.18, 46.12", async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    network = false
    const added = reach(
        addNote,
        { text: 'a' },
        { offline: () => ({ from: 'device' }) },
    )
    await added
    await Bun.sleep(10)
    const queued = outbox()[0]
    if (queued === undefined) throw new Error('nothing was queued')
    expect(queued.value).toBe(added as unknown as typeof queued.value)
    expect(queued.value.synced()).toBe(false)
    network = true
    answers.set(
        '/rpc/addNote',
        () =>
            new Response(
                JSON.stringify({
                    type: 'Invalid',
                    status: 422,
                    title: 'Invalid',
                }),
                {
                    status: 422,
                    headers: { 'content-type': 'application/problem+json' },
                },
            ),
    )
    await delivered()
    expect(queued.value.error()?.name).toBe('Invalid')
    network = false
    queued.retry()
    await Bun.sleep(30)
    expect(queued.value.error()).toBeUndefined()
    expect(queued.value.get()).toEqual({ from: 'device' })
    expect(queued.value.synced()).toBe(false)
})

// 18.35 — A COPY WRITTEN HERE READS AGAIN ONCE THE LINE IS DELIVERED, though the server sent it nothing
// while the line waited: what a call's `offline` patched into another `GET`'s copy is the device's
// guess, and the server's value has the call in it now. THE REVERT: drop the `whenDelivered` in
// `muxFor`; the list keeps the device's note and stays unsynced.
test('a GET copy another call patched offline reads again once the line is delivered — 18.35', async () => {
    const listNotes = wire('GET', '/rpc/listNotes') as Caller
    const addNote = wire('POST', '/rpc/addNote') as Caller
    // Alive for a minute, so nothing but the delivered line has it read again.
    let from = 'server'
    answers.set('/rpc/listNotes', () =>
        Response.json(
            { from, path: '/rpc/listNotes' },
            { headers: { 'cache-control': 'private, max-age=60' } },
        ),
    )
    const notes = reach(listNotes, {}) as Call & {
        patch(mutate: (held: { from: string }) => void): void
    }
    await notes
    network = false
    await addNote(
        { text: 'b' },
        {
            offline: (args) => {
                notes.patch((held) => {
                    held.from = 'device'
                })
                return args
            },
        },
    )
    await Bun.sleep(10)
    expect(notes.get()).toEqual({ from: 'device', path: '/rpc/listNotes' })
    expect(notes.synced()).toBe(false)
    from = 'server, with the call'
    network = true
    await delivered()
    await Bun.sleep(10)
    expect(outbox()).toEqual([])
    expect(notes.get()).toEqual({
        from: 'server, with the call',
        path: '/rpc/listNotes',
    })
    expect(notes.synced()).toBe(true)
})

// 46.12 — A CALL RETRIED WHILE ANOTHER IS SENT is sent in that walk, though it is ahead of the call in flight.
// THE REVERT: walk a copy of the line read as the walk starts; the retried call waits for the next reason to
// send, 0 sends.
test('a call retried while another is sent is sent at once — 46.12', async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    const addTag = wire('POST', '/rpc/addTag') as Caller
    const offline = { offline: () => ({ from: 'device' }) }
    network = false
    await addNote({ text: 'one' }, offline)
    await addTag({ text: 'two' }, offline)
    await Bun.sleep(10)
    network = true
    answers.set('/rpc/addNote', () => new Response(null, { status: 422 }))
    const tagged = Promise.withResolvers<Response>()
    answers.set('/rpc/addTag', () => tagged.promise as never)
    deliver()
    await Bun.sleep(30)
    answers.delete('/rpc/addNote')
    sent.length = 0
    for (const call of outbox(addNote as never)) call.retry()
    await Bun.sleep(10)
    tagged.resolve(Response.json({ ok: true }))
    await Bun.sleep(30)
    expect(sent.map((send) => send.path)).toEqual(['/rpc/addNote'])
    expect(outbox()).toEqual([])
})

// 46.21 — A RETRY BEHIND A LINE TOLD TO WAIT WAITS WITH IT. THE REVERT: send on past a call answered for now;
// the retried call is sent ahead of it, 2 sends.
test('a call retried behind one answered for now is not sent ahead of its wait — 46.12, 46.21', async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    const addTag = wire('POST', '/rpc/addTag') as Caller
    const offline = { offline: () => ({ from: 'device' }) }
    network = false
    await addNote({ text: 'one' }, offline)
    await addTag({ text: 'two' }, offline)
    await Bun.sleep(10)
    network = true
    sent.length = 0
    const noted = Promise.withResolvers<Response>()
    answers.set('/rpc/addNote', () => noted.promise as never)
    deliver()
    await Bun.sleep(10)
    for (const call of outbox(addTag as never)) call.retry()
    await Bun.sleep(10)
    answers.set(
        '/rpc/addNote',
        () =>
            new Response(null, {
                status: 503,
                headers: { 'retry-after': '60' },
            }),
    )
    noted.resolve(
        new Response(null, { status: 503, headers: { 'retry-after': '60' } }),
    )
    await Bun.sleep(40)
    expect(sent.map((send) => send.path)).toEqual(['/rpc/addNote'])
})

// 46.13 — A CALL DISCARDED AS ITS ANSWER LANDS stays discarded, whichever turn of the send it falls in. THE
// REVERT: drop it from the line after the shelf's write alone; the answer finds it standing and keeps it again.
test('a call discarded in any turn its answer lands in is not kept again — 46.13', async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    const kept: number[] = []
    for (let turns = 0; turns < 60; turns += 1) {
        network = false
        await addNote(
            { text: `note ${turns}` },
            { offline: () => ({ from: 'device' }) },
        )
        await Bun.sleep(1)
        network = true
        const noted = Promise.withResolvers<Response>()
        answers.set('/rpc/addNote', () => noted.promise as never)
        deliver()
        await Bun.sleep(1)
        const queued = outbox()[0]
        noted.resolve(new Response(null, { status: 503 }))
        for (let turn = 0; turn < turns; turn += 1) await null
        queued?.discard()
        await Bun.sleep(1)
        // What the shelf holds is what the next send reads, and a line holding nothing sends none.
        network = false
        await addNote(
            { text: `next ${turns}` },
            { offline: () => ({ from: 'device' }) },
        )
        network = true
        answers.set('/rpc/addNote', () => new Response(null, { status: 503 }))
        deliver()
        await Bun.sleep(1)
        if (outbox().length !== 1) kept.push(turns)
        resetOutbox()
    }
    expect(kept).toEqual([])
})

// 46.21 — THE WAIT IS THE LINE'S, whatever is queued or retried behind its head. THE REVERTS: let a `later` with
// no time of its own shorten the wait, and the head is asked again by the backoff, 2 sends; deliver on any call's
// retry, and it is asked at once, 2 sends.
test('a line told to wait waits, whatever is queued or retried behind its head — 46.21', async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    const addTag = wire('POST', '/rpc/addTag') as Caller
    const offline = { offline: () => ({ from: 'device' }) }
    network = false
    await addNote({ text: 'one' }, offline)
    await addTag({ text: 'two' }, offline)
    await Bun.sleep(10)
    network = true
    answers.set(
        '/rpc/addNote',
        () =>
            new Response(null, {
                status: 503,
                headers: { 'retry-after': '60' },
            }),
    )
    sent.length = 0
    await delivered()
    for (const call of outbox(addTag as never)) call.retry()
    await Bun.sleep(20)
    expect(sent.filter((send) => send.path === '/rpc/addNote').length).toBe(1)
    const waits: number[] = []
    const spy = spyOn(globalThis, 'setTimeout').mockImplementation(((
        _run: () => void,
        wait: number,
    ) => {
        waits.push(wait)
        return 0
    }) as unknown as typeof setTimeout)
    network = false
    try {
        await addTag({ text: 'three' }, offline)
        for (let turn = 0; turn < 50; turn += 1) await null
    } finally {
        spy.mockRestore()
    }
    expect(Math.max(...waits)).toBeGreaterThan(50_000)
})

// 46.21 — THE WAIT IS THE CALL'S IT WAS NAMED FOR, and ends with the line delivered. THE REVERTS: send on past a
// call still told to wait, and retrying a refused call ahead of it sends it too, 2 sends; hold the time named
// for the line rather than its call, and a call queued after the line was delivered waits it, over a minute.
test('a call told to wait is passed over by a retry ahead of it, and the wait ends with the line — 46.21, 46.8', async () => {
    const addNote = wire('POST', '/rpc/addNote') as Caller
    const addTag = wire('POST', '/rpc/addTag') as Caller
    const offline = { offline: () => ({ from: 'device' }) }
    network = false
    await addNote({ text: 'one' }, offline)
    await addTag({ text: 'two' }, offline)
    await Bun.sleep(10)
    network = true
    answers.set('/rpc/addNote', () => new Response(null, { status: 422 }))
    answers.set(
        '/rpc/addTag',
        () =>
            new Response(null, {
                status: 503,
                headers: { 'retry-after': '60' },
            }),
    )
    await delivered()
    sent.length = 0
    answers.delete('/rpc/addNote')
    for (const call of outbox(addNote as never)) call.retry()
    await Bun.sleep(30)
    expect(sent.map((send) => send.path)).toEqual(['/rpc/addNote'])
    answers.delete('/rpc/addTag')
    for (const call of outbox(addTag as never)) call.retry()
    await Bun.sleep(30)
    expect(outbox()).toEqual([])
    const waits: number[] = []
    const spy = spyOn(globalThis, 'setTimeout').mockImplementation(((
        _run: () => void,
        wait: number,
    ) => {
        waits.push(wait)
        return 0
    }) as unknown as typeof setTimeout)
    network = false
    try {
        await addTag({ text: 'three' }, offline)
        for (let turn = 0; turn < 50; turn += 1) await null
    } finally {
        spy.mockRestore()
    }
    expect(Math.max(...waits)).toBeLessThan(5_000)
})

// 46.8, 46.21 — THE PAGE COMING INTO VIEW SENDS, and leaves the wait a call was told where it is. THE REVERT:
// send the head of the line whatever its `notBefore`; the told call is sent again at once, 1 send.
test('a page coming into view sends nothing a Retry-After holds — 46.8, 46.21', async () => {
    const addTag = wire('POST', '/rpc/addTag') as Caller
    network = false
    await addTag({ text: 'one' }, { offline: () => ({ from: 'device' }) })
    await Bun.sleep(10)
    network = true
    answers.set(
        '/rpc/addTag',
        () =>
            new Response(null, {
                status: 503,
                headers: { 'retry-after': '60' },
            }),
    )
    await delivered()
    sent.length = 0
    document.dispatchEvent(new Event('visibilitychange'))
    await Bun.sleep(30)
    expect(sent).toEqual([])
})

type Appending = {
    append(
        entry: unknown,
        options?: {
            offline?: (entry: unknown) => unknown
            key?: string
            signal?: AbortSignal
        },
    ): Promise<unknown>
}

// 16.144, 46.16 — A SOURCE'S WRITE WAITS IN THE OUTBOX AS A MUTATION DOES: it settles to its stand-in,
// is found by its member and by its `rpc`, and is sent under one key each time. THE REVERTS: drop
// `offline` from what `sendsMembers` reads; the first append refuses at 503. Match a call by
// `handler.method` alone; the `rpc` finds none.
test("a source's write with no answer is queued and sent again under its key — 16.144, 46.16", async () => {
    const events = wire(['GET', 'POST'], '/rpc/events', {
        faces: { append: 'POST' },
    }) as unknown as Appending & Parameters<typeof outbox>[0]
    const append = events.append as unknown as Parameters<typeof outbox>[0]
    network = false
    const settled = await events.append(
        { kind: 'a' },
        { offline: (entry) => ({ waiting: entry }) },
    )
    expect(settled).toEqual({ waiting: { kind: 'a' } })
    expect([
        outbox(append).length,
        outbox(events).length,
        outbox(append)[0]?.args,
    ]).toEqual([1, 1, { given: [{ kind: 'a' }] }])
    network = true
    // 16.83 — behind one not yet delivered, a second waits rather than overtaking it.
    await events.append({ kind: 'b' }, { offline: () => 'waiting' })
    await delivered()
    const posts = sent.filter((each) => each.method === 'POST')
    const [first, resent, second] = posts
    expect(outbox().length).toBe(0)
    expect(posts.length).toBe(3)
    expect(typeof first?.key).toBe('string')
    expect(resent?.key).toBe(first?.key as string)
    expect(second?.key).not.toBe(first?.key as string)
})

// 16.144 — TWO WRITES OF THE SAME THING ARE TWO: a load is joined by a call given the same args (1.8),
// and an entry appended twice is two entries. THE REVERT: send a member through a `wire` copy of its
// verb; one send.
test('a source written the same thing twice at once is sent twice — 16.144', async () => {
    const events = wire(['GET', 'POST'], '/rpc/events', {
        faces: { append: 'POST' },
    }) as unknown as Appending
    await Promise.all([events.append('a'), events.append('a')])
    expect(sent.filter((each) => each.method === 'POST').length).toBe(2)
})

// 16.144 — a write's `signal` ends its request. THE REVERT: hand `answerOf` no signal; it settles.
test("a source's write ends with its signal — 16.144", async () => {
    const events = wire(['GET', 'POST'], '/rpc/events', {
        faces: { append: 'POST' },
    }) as unknown as Appending
    const ended = new AbortController()
    const signals: (AbortSignal | null | undefined)[] = []
    const answering = globalThis.fetch
    globalThis.fetch = (async (_: string, init?: RequestInit) => {
        signals.push(init?.signal)
        return Response.json(1)
    }) as unknown as typeof fetch
    try {
        await events.append('a', { signal: ended.signal })
    } finally {
        globalThis.fetch = answering
    }
    expect(signals[0]).toBe(ended.signal)
})

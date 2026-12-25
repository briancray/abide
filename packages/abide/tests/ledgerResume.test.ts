// 18.50 — A READ OF A LEDGER CARRIES ON PAST WHAT ITS READER HOLDS: an event stream by its
// `Last-Event-ID`, and a page's copy once the connection it was read over is open again. What is gated is
// the entries SENT as much as the copy they leave: one read again from its start ends up the same.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { ledger, rpc } from '#server'
import type { App } from '#server/createApp.ts'
import type { Logged } from '#shared/ledger.ts'
import { PRINCIPAL_HEADER } from '#shared/PRINCIPAL_HEADER.ts'
import { principalRotated } from '#shared/principalRotated.ts'
import { reachOf } from '#shared/rpc.ts'
import { resetSocketWire } from '#ui/socketWire.ts'
import { wire } from '#ui/wire.ts'

import { HANG_MILLISECONDS } from './HANG_MILLISECONDS.ts'
import { inMemoryApp } from './inMemoryApp.ts'
import { installMuxLoopback } from './muxLoopback.ts'

// An origin of this file's own, as the muxes are process-wide.
const ORIGIN = 'http://ledger-resume.test'

let calls = ledger<string>()
let app: App
// Those the tests replaced.
const apps: App[] = []
const served = async (): Promise<App> =>
    inMemoryApp({ 'feed.rpc.ts': { default: rpc(calls) } })

// Each entry the mux sent, by number, over every connection.
const sent: number[] = []
const sockets: { onclose: (() => void) | null; readyState: number }[] = []
let restoreSocket = (): void => {}
let loopback: typeof WebSocket

beforeAll(async () => {
    app = await served()
    restoreSocket = installMuxLoopback((request) => app.fetch(request))
    loopback = globalThis.WebSocket
    globalThis.WebSocket = class extends (loopback as unknown as new (
        url: string,
    ) => { onmessage: ((event: { data: string }) => void) | null }) {
        constructor(url: string) {
            super(url)
            sockets.push(this as unknown as (typeof sockets)[number])
            // The stand-in hands each frame to `onmessage`, which the mux sets once built.
            queueMicrotask(() => {
                const read = this.onmessage
                this.onmessage = (event) => {
                    const { lines } = JSON.parse(event.data) as {
                        lines?: string
                    }
                    for (const line of lines?.split('\n') ?? [])
                        if (line !== '') sent.push(JSON.parse(line).seq)
                    read?.(event)
                }
            })
        }
    } as unknown as typeof WebSocket
})
afterAll(async () => {
    globalThis.WebSocket = loopback
    restoreSocket()
    resetSocketWire()
    // Together and last: a stop ends every wait in the process.
    await Promise.all([app.stop(), ...apps.map((each) => each.stop())])
})

/** The connection the copies are read over, closed as a network drops one. */
function drop(): void {
    const socket = sockets.at(-1) as (typeof sockets)[number]
    socket.readyState = 3
    socket.onclose?.()
}

async function until(holds: () => boolean, what: string): Promise<void> {
    const givenUp = Date.now() + HANG_MILLISECONDS
    while (!holds()) {
        if (Date.now() > givenUp) throw new Error(`never ${what}`)
        await Bun.sleep(5)
    }
}

type Copy = {
    get(): Logged<string>[] | undefined
    ready(): boolean
    error(): unknown
} & PromiseLike<unknown>
const shows = (copy: Copy): string =>
    !copy.ready()
        ? ''
        : (copy.get() ?? [])
              .map(({ seq, entry }) => `${seq}:${entry}`)
              .join(' ')

// THE REVERT: hand `restart` to `entryOf(args).refresh()` whoever is signed in, as every other stream's is;
// `sent` is 1,2,1,2,3.
test('a page’s copy is carried on past what it holds once its connection is back — 18.51', async () => {
    await calls.append('one')
    await calls.append('two')
    const copy = reachOf(
        wire('GET', `${ORIGIN}/feed`, { stream: true }),
    ) as unknown as Copy
    await until(() => shows(copy) === '1:one 2:two', 'held both')
    drop()
    const opened = sockets.length
    // Dropped again with nothing new to say: its head goes out at once, so neither drop is a refusal.
    await until(() => sockets.length > opened, 'opened again')
    await Bun.sleep(50)
    drop()
    await until(() => sockets.length > opened + 1, 'opened a third time')
    await calls.append('three')
    await until(() => shows(copy) === '1:one 2:two 3:three', 'carried on')
    expect(`sent: ${sent}, error: ${copy.error()}`).toBe(
        'sent: 1,2,3, error: undefined',
    )
})

// 18.25 — A SIGN-IN IS ANOTHER READER, whose copy is read again from its start. THE REVERT: leave
// `sameCaller` standing in `reopen`; no 1 is sent again.
test('a copy whose caller changed is read again from its start — 18.25, 18.51', async () => {
    const copy = reachOf(
        wire('GET', `${ORIGIN}/feed`, { stream: true }),
        { from: 0 },
    ) as unknown as Copy
    await until(() => shows(copy) === '1:one 2:two 3:three', 'held all')
    sent.length = 0
    principalRotated(
        new Response(null, { headers: { [PRINCIPAL_HEADER]: 'moved' } }),
        'GET',
    )
    await calls.append('four')
    await until(() => shows(copy).endsWith('4:four'), 'read again')
    // This copy and the one the test before left standing, each from its first entry.
    expect(sent.filter((seq) => seq === 1).length).toBe(2)
    expect(shows(copy)).toBe('1:one 2:two 3:three 4:four')
})

// 58.17 — ANOTHER LOG'S NUMBERS SAY NOTHING OF THIS ONE: a ledger in memory, and the app started again.
// THE REVERT: compare the number alone in `positionIn`; the copy keeps `1:one …` and gains nothing.
test('a copy whose log is another by the time it is back is read again — 18.51, 58.17', async () => {
    const copy = reachOf(
        wire('GET', `${ORIGIN}/feed`, { stream: true }),
        { from: 0, live: true },
    ) as unknown as Copy
    await until(() => shows(copy).endsWith('4:four'), 'held all')
    calls = ledger<string>()
    for (const entry of ['uno', 'dos', 'tres', 'cuatro', 'cinco'])
        await calls.append(entry)
    apps.push(app)
    app = await served()
    drop()
    await until(
        () => shows(copy) === '1:uno 2:dos 3:tres 4:cuatro 5:cinco',
        'read the other log',
    )
})

/** The next `count` events of `answer`'s stream, as `id data`. */
async function events(answer: Response, count: number): Promise<string[]> {
    const reader = (answer.body as ReadableStream<BufferSource>)
        .pipeThrough(new TextDecoderStream())
        .getReader()
    const read: string[] = []
    let text = ''
    while (read.length < count) {
        const { value, done } = await reader.read()
        if (done) break
        text += value
        const frames = text.split('\n\n')
        text = frames.pop() ?? ''
        for (const frame of frames) {
            const id = /^id: (.*)$/m.exec(frame)?.[1]
            const data = /^data: (.*)$/m.exec(frame)?.[1]
            if (data !== undefined) read.push(`${id} ${JSON.parse(data).entry}`)
        }
    }
    await reader.cancel()
    return read
}

// THE REVERT: write no `id` in `bodyOf`, and an `EventSource` has nothing to send back: `undefined one`.
test('an event stream of a ledger resumes past its Last-Event-ID — 18.50', async () => {
    const feed = ledger<string>()
    await using own = await inMemoryApp({
        'feed.rpc.ts': { default: rpc(feed) },
    })
    for (const entry of ['one', 'two', 'three']) await feed.append(entry)
    const ask = (held?: string): Promise<Response> =>
        own.fetch(
            new Request(`${ORIGIN}/feed`, {
                headers: {
                    accept: 'text/event-stream',
                    ...(held === undefined ? {} : { 'last-event-id': held }),
                },
            }),
        )
    const first = await events(await ask(), 2)
    const log = (first[0] as string).split(':')[0]
    expect(first).toEqual([`${log}:1 one`, `${log}:2 two`])
    expect(await events(await ask(`${log}:2`), 1)).toEqual([`${log}:3 three`])
    // Another log's, a number past the last, and what is no position: read from the start.
    for (const held of ['other:2', `${log}:9`, `${log}:x`])
        expect(await events(await ask(held), 1)).toEqual([`${log}:1 one`])
})

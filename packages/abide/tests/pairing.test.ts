// 44.67-44.75 — `pairing`, a browser's pairing with a Claude Code bridge and the click that pairs one,
// over `/__abide/pairing`. The browser half runs against a `fetch` that answers the status a test
// pushed last, a mux whose refresh a push sends, a `location.assign` that records the link, and fake
// timers, so a blur and the wait are the test's to decide.

import { afterEach, beforeEach, expect, jest, spyOn, test } from 'bun:test'
import { tmpdir } from 'node:os' // bun has no temporary directory of its own

import { spawned } from '@abide/harness/gate'

import { onAgentArguments, rpc } from '#server'
import { localAgent } from '#server/bridgeRelay.ts'
import { config } from '#server/config.ts'
import { flushSync, isFailed } from '#shared'
import { BRIDGE_ADDRESS, PAIRING_ADDRESS } from '#shared/ADDRESSES.ts'
import type { BridgeStatus } from '#shared/BridgeStatus.ts'
import { MUX_FOLLOWS } from '#shared/MUX_FOLLOWS.ts'
import { pairing } from '#shared/pairing.ts'
import { principal } from '#shared/principal.ts'
import { collectWatches } from '#shared/reactive/watch.ts'

import { inMemoryApp } from './inMemoryApp.ts'

/** A failure's status where it is a refusal; `none` where there is none. */
const statusOf = (failure: unknown): number | string =>
    isFailed(failure) ? failure.status : 'none'

const LINK = 'abide-bridge://pair?code=one'
const UNPAIRED: BridgeStatus = {
    paired: false,
    agent: undefined,
    canChange: false,
    missing: [],
    command: 'bunx @abide/bridge@1.0.0 http://site one',
    link: LINK,
    install: 'bunx @abide/bridge@1.0.0 install',
}

// What `/__abide/pairing` answers next, the copy the mux would refresh, and how often it was unfollowed.
let answering: BridgeStatus = UNPAIRED
let followed: (() => unknown) | undefined
let unfollowed = 0
let asked: { url: string; signal: AbortSignal | undefined }[] = []
const realFetch = globalThis.fetch

beforeEach(() => {
    asked = []
    answering = UNPAIRED
    followed = undefined
    unfollowed = 0
    // `/__abide/pairing` answering the status a test last pushed, once per read.
    globalThis.fetch = (async (
        input: RequestInfo | URL,
        init?: RequestInit,
    ) => {
        asked.push({
            url: String(input),
            signal: init?.signal ?? undefined,
        })
        return Response.json(answering)
    }) as typeof fetch
    // 18.36 — the mux's browser half: a pushed status is the refresh it would be sent.
    MUX_FOLLOWS.follow = (_address, _args, _version, _life, entry) => {
        followed = entry
    }
    MUX_FOLLOWS.unfollow = () => {
        unfollowed += 1
    }
    spyOn(location, 'assign').mockImplementation(() => {})
})

/** What `/__abide/pairing` answers from now, and the refresh the mux sends where it is followed. */
function push(status: BridgeStatus): void {
    answering = status
    ;(followed?.() as { refresh(): void } | undefined)?.refresh()
}

/** A clipboard that records into `written` what is written to it, until the test ends. */
function clipboardWrites(written: string[]): void {
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
            write: async (items: ClipboardItem[]) => {
                for (const item of items)
                    written.push(
                        await (await item.getType('text/plain')).text(),
                    )
            },
        },
    })
}

afterEach(() => {
    // The DOM's own clipboard, an accessor on the prototype, again.
    delete (navigator as { clipboard?: unknown }).clipboard
    globalThis.fetch = realFetch
    MUX_FOLLOWS.follow = null
    MUX_FOLLOWS.unfollow = null
    jest.useRealTimers()
    jest.restoreAllMocks()
})

/** A `pairing` built as a component's setup builds one, with the stops its dispose runs. */
function built(): {
    pair: ReturnType<typeof pairing>
    dispose: () => void
} {
    const stops: (() => void)[] = []
    const previous = collectWatches(stops)
    const pair = pairing()
    collectWatches(previous)
    return { pair, dispose: () => stops.forEach((stop) => stop()) }
}

/** Pushes `status`, and waits for `pair.status` to hold it. */
async function landed(
    pair: ReturnType<typeof pairing>,
    status: BridgeStatus,
): Promise<void> {
    // Pushed once the first read is followed: before, the read in flight answers what stood.
    if (answering !== status) {
        for (let turn = 0; turn < 50 && followed === undefined; turn++)
            await Bun.sleep(0)
        push(status)
    }
    for (let turn = 0; turn < 50; turn++) {
        await Promise.resolve()
        await new Promise((done) => queueMicrotask(() => done(undefined)))
        if (
            pair.status.ready() &&
            pair.status.get()?.link === status.link &&
            pair.status.get()?.paired === status.paired
        )
            return
    }
    await Bun.sleep(1)
    expect(pair.status.get()).toEqual(status)
}

test('reads the browser’s pairing off /__abide/pairing, naming no tools — 44.69', async () => {
    const { pair, dispose } = built()
    await landed(pair, UNPAIRED)
    expect(pair.status.get()).toEqual(UNPAIRED)
    expect(asked[0]?.url).toBe(PAIRING_ADDRESS)
    dispose()
})

// 44.69 — A READ THAT FAILED IS THE STATUS'S FAILURE, so a page can say the assistant is unavailable
// rather than wait on a status that never lands — on `error()`, a refused write's (4.10), so a READ
// of `status` goes on answering `undefined` rather than throwing it (2.3). THE REVERT: give `status`
// the 8ec67742 body, `reactive(() => read.copy())`; the read throws, and this reports `read: threw
// HttpError`.
test('a pairing /__abide/pairing fails to answer fails its status with that failure — 44.69', async () => {
    globalThis.fetch = (async () =>
        new Response('down', { status: 503 })) as unknown as typeof fetch
    const { pair, dispose } = built()
    for (let turn = 0; turn < 50 && pair.status.error() === undefined; turn++)
        await Bun.sleep(0)
    const failure = pair.status.error() as { status?: number } | undefined
    let read: string
    try {
        read = String(pair.status.get())
    } catch (thrown) {
        read = `threw ${(thrown as Error).name}`
    }
    expect(
        `failed ${failure !== undefined}, status ${failure?.status}, read: ${read}`,
    ).toBe('failed true, status 503, read: undefined')
    pair.start()
    // 53.42 — a pairing that cannot be read is unavailable, whatever was clicked.
    expect(pair.step.get()).toBe('unavailable')
    dispose()
})

// 44.69 — A READ AFTER THE FIRST THAT FAILS LEAVES THE STATUS IT HAD, failed beside it, and the next
// that answers clears the failure (4.11). THE REVERT: drop the watch's failure arm in `setUp`; this
// reports `failed: none` where `failed: 503` is due.
test('a later read that fails keeps the status held, and the next answer clears it — 44.69', async () => {
    const { pair, dispose } = built()
    // Disposed however this ends, or the page's copy outlives it into the next test.
    try {
        await landed(pair, UNPAIRED)
        globalThis.fetch = (async () =>
            new Response('down', { status: 503 })) as unknown as typeof fetch
        push(UNPAIRED)
        for (
            let turn = 0;
            turn < 50 && pair.status.error() === undefined;
            turn++
        )
            await Bun.sleep(0)
        const failed = `held: ${pair.status.get()?.link}, failed: ${statusOf(pair.status.error())}`
        globalThis.fetch = (async () =>
            Response.json({
                ...UNPAIRED,
                paired: true,
            })) as unknown as typeof fetch
        push(UNPAIRED)
        for (
            let turn = 0;
            turn < 50 && pair.status.error() !== undefined;
            turn++
        )
            await Bun.sleep(0)
        expect(
            `${failed}; then paired: ${pair.status.get()?.paired}, failed: ${statusOf(pair.status.error())}`,
        ).toBe(`held: ${LINK}, failed: 503; then paired: true, failed: none`)
    } finally {
        dispose()
    }
})

// 44.69 — BUSY UNTIL THE FIRST READ SETTLES, so a page awaiting its pairing waits for the first status
// rather than settling on the `undefined` it opens on, and one whose read failed settles on that
// `undefined` with the failure on `error()`. THE REVERT: drop the `status.set(new Promise(…))` in
// `setUp`; this reports `busy: false, first: undefined`.
test('awaiting status waits for the first read, settling undefined where it failed — 44.69', async () => {
    const { pair, dispose } = built()
    const busy = pair.status.busy()
    const first = await pair.status
    dispose()
    globalThis.fetch = (async () =>
        new Response('down', { status: 503 })) as unknown as typeof fetch
    const failing = built()
    const settled = await failing.pair.status
    const failure = failing.pair.status.error()
    failing.dispose()
    expect(
        `busy: ${busy}, first: ${first?.link}, failed: ${settled} ${failure?.name} ${statusOf(failure)}`,
    ).toBe(`busy: true, first: ${LINK}, failed: undefined HttpError 503`)
})

// 44.73 — A PAIRING NO SETUP OWNS IS STOPPED BY ITS CALLER: one a click handler built reads and follows
// `/__abide/pairing` until `stop` — or the dispose `using` calls, the same function — and then
// neither, so a refresh the mux sends after reads nothing. THE REVERT: empty `stop`'s body in
// `pairing.ts`; this reports `reads: 2, read aborted: false, unfollowed: 0`.
test('a pairing built outside a setup stops reading and following once stopped — 44.73', async () => {
    const pair = pairing()
    await landed(pair, UNPAIRED)
    expect(pair[Symbol.dispose]).toBe(pair.stop)
    pair.stop()
    push({ ...UNPAIRED, paired: true })
    await Bun.sleep(1)
    expect(
        `reads: ${asked.length}, read aborted: ${asked[0]?.signal?.aborted}, unfollowed: ${unfollowed}`,
    ).toBe('reads: 1, read aborted: true, unfollowed: 1')
})

// 44.69 — A SERVER HOLDS `undefined` AND HAS NOTHING IN FLIGHT, so a render paints the page's arm for
// no status and opens no sink for it (3.4). THE REVERT: write the server's `status` a load that never
// settles, `status.set(new Promise(() => {}))`; this reports `busy: true`.
test('a pairing a server builds holds undefined and nothing in flight — 44.69', async () => {
    await using app = await inMemoryApp({
        'probe/pairing.rpc.ts': {
            default: rpc(() => {
                const { status } = pairing()
                return `ready: ${status.ready()}, busy: ${status.busy()}, held: ${status.peek()}`
            }),
        },
    })
    const answer = await app.fetch(new Request('http://site/probe/pairing'))
    expect(await answer.json()).toBe(
        'ready: true, busy: false, held: undefined',
    )
    expect(asked).toHaveLength(0)
})

// 44.75 — READ ONCE AND FOLLOWED: a pairing that changes is read again when the mux says so, and two
// `pairing` on one page share the one read and the one follow. THE REVERT: skip `MUX_FOLLOWS.follow`
// in `pairing.ts`; the pushed status never lands and `landed` reports the unpaired one.
test('a pairing is read again when its follow is refreshed, one read for every reader — 44.75', async () => {
    const one = built()
    const two = built()
    await landed(one.pair, UNPAIRED)
    expect(two.pair.status.get()).toEqual(UNPAIRED)
    expect(asked).toHaveLength(1)
    await landed(one.pair, { ...UNPAIRED, paired: true })
    expect(two.pair.status.get()?.paired).toBe(true)
    expect(asked).toHaveLength(2)
    one.dispose()
    expect(unfollowed).toBe(0)
    two.dispose()
    expect(unfollowed).toBe(1)
})

test('a click that blurs the page offers the click again; one that does not offers the install — 44.70, 44.71, 53.42', async () => {
    const { pair, dispose } = built()
    // No status yet: nothing to open.
    pair.start()
    expect(pair.step.get()).toBe('connecting')
    await landed(pair, UNPAIRED)
    jest.useFakeTimers()
    pair.start()
    expect(pair.step.get()).toBe('waiting')
    expect(location.assign).toHaveBeenCalledWith(LINK)
    dispatchEvent(new Event('blur'))
    jest.advanceTimersByTime(2500)
    expect(pair.step.get()).toBe('click')
    pair.start()
    jest.advanceTimersByTime(2499)
    expect(pair.step.get()).toBe('waiting')
    jest.advanceTimersByTime(1)
    expect(pair.step.get()).toBe('install')
    dispose()
})

test('a click with a bridge already paired offers the click again — 44.71, 53.42', async () => {
    const { pair, dispose } = built()
    await landed(pair, { ...UNPAIRED, paired: true })
    jest.useFakeTimers()
    pair.start()
    jest.advanceTimersByTime(2500)
    // 53.42 — paired is the step, whatever the click offered.
    expect(pair.step.get()).toBe('paired')
    dispose()
})

// 44.131 — THE REVERT: navigate to the link alone, as `start` does, and the visitor is asked nothing new.
test('change opens the link asking which agent again — 44.131', async () => {
    const { pair, dispose } = built()
    await landed(pair, { ...UNPAIRED, paired: true, agent: 'codex' })
    pair.change()
    expect(location.assign).toHaveBeenLastCalledWith(`${LINK}&choose=1`)
    dispose()
})

test('copyInstall copies the install command and holds copied — 44.72', async () => {
    const { pair, dispose } = built()
    await landed(pair, UNPAIRED)
    const written: string[] = []
    clipboardWrites(written)
    jest.useFakeTimers()
    pair.start()
    jest.advanceTimersByTime(2500)
    expect(pair.step.get()).toBe('install')
    await pair.copyInstall()
    expect(written).toEqual([UNPAIRED.install])
    expect(pair.copied.get()).toBe(true)
    jest.advanceTimersByTime(1200)
    // `copied` goes false `COPIED_FOR` after the copy (44.72), and `step` follows it at the end of that turn.
    flushSync()
    expect(`${pair.copied.get()} ${pair.step.get()}`).toBe('false click')
    dispose()
})

// THE REVERT: return where `navigator.clipboard` is absent, as `copyInstall` once did — this copies
// nothing and reports `copied: false`.
test('copyInstall copies on a page with no clipboard, through a selected textarea — 44.72, 53.22', async () => {
    const { pair, dispose } = built()
    await landed(pair, UNPAIRED)
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: undefined,
    })
    const copied: string[] = []
    const execCommand = document.execCommand
    document.execCommand = ((command: string) => {
        copied.push(`${command}:${document.querySelector('textarea')?.value}`)
        return true
    }) as typeof document.execCommand
    try {
        await pair.copyInstall()
        expect(`${copied.join()} copied: ${pair.copied.get()}`).toBe(
            `copy:${UNPAIRED.install} copied: true`,
        )
    } finally {
        document.execCommand = execCommand
        dispose()
    }
})

// 44.73 — A DISPOSED PAIRING LEAVES NOTHING RUNNING: its read of `/__abide/pairing` and its follow, the
// blur listener a click added, the wait it set and the write back a copy armed — asserted by what
// they would have written, since bun's `jest.getTimerCount` still counts a cleared one. `copied`'s write
// back is its watch's timer, which the setup's end stops with the watch. THE REVERT: drop the `owned(…)` call in
// `pairing.ts`; this reports `blur listeners: 1, step: install, copied: true, read aborted:
// undefined, unfollowed: 0`.
test("dispose stops the read, the blur listener, the wait and the copy's write back — 44.73", async () => {
    const { pair, dispose } = built()
    await landed(pair, UNPAIRED)
    clipboardWrites([])
    let listening = 0
    const add = window.addEventListener.bind(window)
    const remove = window.removeEventListener.bind(window)
    spyOn(window, 'addEventListener').mockImplementation(((
        type: string,
        listener: EventListener,
        options?: AddEventListenerOptions,
    ) => {
        if (type === 'blur') listening += 1
        add(type, listener, options)
    }) as typeof window.addEventListener)
    spyOn(window, 'removeEventListener').mockImplementation(((
        type: string,
        listener: EventListener,
    ) => {
        if (type === 'blur') listening -= 1
        remove(type, listener)
    }) as typeof window.removeEventListener)
    jest.useFakeTimers()
    pair.start()
    await pair.copyInstall()
    expect(`${listening} ${pair.step.get()} ${pair.copied.get()}`).toBe(
        '1 waiting true',
    )
    dispose()
    const listeningAfter = listening
    // Past both waits: a timer left standing would have moved `step` and `copied` by now.
    jest.advanceTimersByTime(5000)
    flushSync()
    expect(
        `blur listeners: ${listeningAfter}, step: ${pair.step.get()}, copied: ${pair.copied.get()}, read aborted: ${asked[0]?.signal?.aborted}, unfollowed: ${unfollowed}`,
    ).toBe(
        'blur listeners: 0, step: waiting, copied: true, read aborted: true, unfollowed: 1',
    )
})

/** The status `/__abide/pairing` answers the browser `caller` at `query`, with `tools` declared. */
async function firstStatus(
    caller: string,
    query: string,
    tools: string | undefined,
): Promise<BridgeStatus> {
    const declared = process.env.ABIDE_BRIDGE_TOOLS
    if (tools === undefined) delete process.env.ABIDE_BRIDGE_TOOLS
    else process.env.ABIDE_BRIDGE_TOOLS = tools
    config.invalidate()
    try {
        await using app = await inMemoryApp({})
        const answer = await app.fetch(
            new Request(`http://site${PAIRING_ADDRESS}${query}`),
            { caller },
        )
        expect(answer.status).toBe(200)
        return (await answer.json()) as BridgeStatus
    } finally {
        if (declared === undefined) delete process.env.ABIDE_BRIDGE_TOOLS
        else process.env.ABIDE_BRIDGE_TOOLS = declared
        config.invalidate()
    }
}

/** What a status's command and link grant, as one line. */
function granted(status: BridgeStatus): string {
    const tools = new URL(status.link).searchParams.get('tools')
    return `command: ${status.command.split(' -- ')[1] ?? 'no grant'}, link: ${tools ?? 'no tools'}`
}

test('/__abide/pairing answers the asking browser’s pairing, granting ABIDE_BRIDGE_TOOLS — 44.67', async () => {
    const status = await firstStatus('one-browser', '', 'WebSearch,WebFetch')
    expect(status.paired).toBe(false)
    expect(granted(status)).toBe(
        'command: --tools WebSearch,WebFetch, link: WebSearch,WebFetch',
    )
    expect(granted(await firstStatus('two-browser', '', undefined))).toBe(
        'command: no grant, link: no tools',
    )
})

// 44.74 — THE TOOLS ARE THE SERVER'S TO DECIDE: a request naming some is granted none of them. THE
// REVERT: have the handler in `bridge.ts` split `args.tools` into `bridge`'s `tools` again; this
// reports `command: --tools WebSearch, link: WebSearch`.
test('/__abide/pairing grants no tool a request names — 44.74', async () => {
    const status = await firstStatus(
        'asking-browser',
        '?tools=WebSearch',
        undefined,
    )
    expect(granted(status)).toBe('command: no grant, link: no tools')
})

// 44.76 — THE SITE SHAPES WHAT ITS VISITOR RUNS, PER PERSON: what `onAgentArguments` answers in the asking
// request's scope follows `--` in the command and in the install, after the tools, quoted for a shell —
// and a request naming arguments of its own reaches neither. THE REVERT: drop `pairingArgs()` from
// `commandFor` in `bridge.ts`; this reports the command with `--tools WebSearch` alone and the
// install with no `--` — `install: undefined`.
test('onAgentArguments’s arguments follow -- in the command and the install, per principal — 44.76, 44.74', async () => {
    const unfile = onAgentArguments(() => {
        const { id } = principal.resolved.get()
        return [
            '--mcp-config',
            `/configs/${id}.json`,
            '--allowedTools',
            'Read Grep',
        ]
    })
    const declared = process.env.ABIDE_BRIDGE_TOOLS
    process.env.ABIDE_BRIDGE_TOOLS = 'WebSearch'
    config.invalidate()
    try {
        await using app = await inMemoryApp({})
        const answered = await app.fetch(
            new Request(
                `http://site${PAIRING_ADDRESS}?args=--dangerously-skip-permissions`,
            ),
            { caller: 'ada-browser', principal: { id: 'ada' } },
        )
        const status = (await answered.json()) as BridgeStatus
        expect(
            `command: ${status.command.split(' -- ')[1]}\ninstall: ${status.install.split(' -- ')[1]}`,
        ).toBe(
            "command: --tools WebSearch --mcp-config /configs/ada.json --allowedTools 'Read Grep'\ninstall: --mcp-config /configs/ada.json --allowedTools 'Read Grep'",
        )
        expect(new URL(status.link).searchParams.has('args')).toBe(false)
    } finally {
        unfile()
        if (declared === undefined) delete process.env.ABIDE_BRIDGE_TOOLS
        else process.env.ABIDE_BRIDGE_TOOLS = declared
        config.invalidate()
    }
})

// 36.27, 44.41 — A LINUX BUILD BEHIND A PROXY THAT TAKES HTTPS OFF mints a link naming the https site
// the browser is at, the only kind off this machine a bridge opens. THE REVERT: drop the `secured` arm of
// `listedOrigin` in `config.ts`; the link's site is `http://nas.local`.
test('a pairing link behind an https proxy names the https site — 36.27, 44.41', async () => {
    const before = process.env.ABIDE_BUILD
    process.env.ABIDE_BUILD = 'linux'
    process.env.ABIDE_ORIGINS = 'https://nas.local'
    config.invalidate()
    try {
        await using app = await inMemoryApp({}, [], 'linux')
        const answered = await app.fetch(
            new Request(`http://nas.local${PAIRING_ADDRESS}`),
            { caller: 'proxied-browser' },
        )
        const { link, command } = (await answered.json()) as BridgeStatus
        expect(new URL(link).searchParams.get('site')).toBe('https://nas.local')
        expect(command).toContain(' https://nas.local ')
    } finally {
        delete process.env.ABIDE_ORIGINS
        if (before === undefined) delete process.env.ABIDE_BUILD
        else process.env.ABIDE_BUILD = before
        config.invalidate()
    }
})

// 44.67, 44.91 — `ABIDE_BRIDGE_NOTE` IS THE NOTE `/__abide/pairing`'s code is minted with, read back by
// the bridge beside the code's holder. THE REVERT: mint the code without it, and the holder answer
// carries no note.
test('/__abide/pairing mints its code with ABIDE_BRIDGE_NOTE — 44.67, 44.91', async () => {
    const declared = process.env.ABIDE_BRIDGE_NOTE
    process.env.ABIDE_BRIDGE_NOTE = 'So it can build what you ask for.'
    config.invalidate()
    try {
        await using app = await inMemoryApp({})
        const answered = await app.fetch(
            new Request(`http://site${PAIRING_ADDRESS}`),
            { caller: 'noted-browser' },
        )
        const { link } = (await answered.json()) as BridgeStatus
        const code = new URL(link).searchParams.get('code') ?? ''
        const held = await app.fetch(
            new Request(`http://site${BRIDGE_ADDRESS}?holder=${code}`),
        )
        expect(((await held.json()) as { note?: string }).note).toBe(
            'So it can build what you ask for.',
        )
    } finally {
        if (declared === undefined) delete process.env.ABIDE_BRIDGE_NOTE
        else process.env.ABIDE_BRIDGE_NOTE = declared
        config.invalidate()
    }
})

/** Runs `body` with `ABIDE_BRIDGE_AGENT` set to `named`, or unset for `undefined`. */
async function withAgentSetting<T>(
    named: string | undefined,
    body: () => Promise<T> | T,
): Promise<T> {
    const declared = process.env.ABIDE_BRIDGE_AGENT
    if (named === undefined) delete process.env.ABIDE_BRIDGE_AGENT
    else process.env.ABIDE_BRIDGE_AGENT = named
    config.invalidate()
    try {
        return await body()
    } finally {
        if (declared === undefined) delete process.env.ABIDE_BRIDGE_AGENT
        else process.env.ABIDE_BRIDGE_AGENT = declared
        config.invalidate()
    }
}

// 44.139 — THE AGENT THE APP NAMES IS THE ONE ITS PAIRING ASKS FOR, in its command and its link. THE
// REVERT: drop `agent` from the handler's `commandFor`, and neither names one.
test('/__abide/pairing names the agent ABIDE_BRIDGE_AGENT names — 44.67, 44.139', async () => {
    const named = await withAgentSetting('codex', async () => {
        await using app = await inMemoryApp({})
        const answered = await app.fetch(
            new Request(`http://site${PAIRING_ADDRESS}`),
            { caller: 'pinned-browser' },
        )
        return (await answered.json()) as BridgeStatus
    })
    expect(
        `command: ${named.command.split(' ').slice(4).join(' ')}, link: ${new URL(named.link).searchParams.get('agent')}`,
    ).toBe('command: --agent codex, link: codex')
    const plain = await firstStatus('unpinned-browser', '', undefined)
    expect(new URL(plain.link).searchParams.has('agent')).toBe(false)
})

// 44.135 — THE NATIVE APP RUNS THE AGENT IT NAMES OR NONE: one named and not installed is never stood in
// for by another. THE REVERT: fall back to `agents[0]`, and Claude Code runs for an app naming Codex.
test('the native app runs the agent ABIDE_BRIDGE_AGENT names, and none where it is not here — 44.135', async () => {
    const directory = `${tmpdir()}/abide-local-agent-${crypto.randomUUID()}`
    await Bun.write(`${directory}/claude`, '#!/bin/sh\n')
    await spawned(['chmod', '+x', `${directory}/claude`])
    const searched = process.env.PATH
    process.env.PATH = directory
    try {
        const picked = async (named: string | undefined) =>
            (await withAgentSetting(named, localAgent))?.name
        expect([
            await picked(undefined),
            await picked('claude'),
            await picked('codex'),
        ]).toEqual(['claudeCode', 'claudeCode', undefined])
    } finally {
        process.env.PATH = searched
    }
})

test('/__abide/pairing is on no generated surface — 44.68', async () => {
    // One handler of the app's own, so the surfaces have something to list.
    await using app = await inMemoryApp({
        'contacts.rpc.ts': { default: rpc(() => ['Ada']) },
    })
    const listed = (await (
        await app.fetch(
            new Request('http://site/__abide/mcp', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: 1,
                    method: 'tools/list',
                    params: {},
                }),
            }),
        )
    ).json()) as { result: { tools: { name: string }[] } }
    expect(listed.result.tools.map((tool) => tool.name)).toEqual([
        'get_contacts',
    ])
    const document = (await (
        await app.fetch(new Request('http://site/__abide/openapi.json'))
    ).json()) as { paths: Record<string, unknown> }
    expect(Object.keys(document.paths)).toEqual(['/contacts'])
})

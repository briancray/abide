// 18.1 — THE MUX, AS A BROWSER HOLDS IT: one web socket per page, over which every `GET` the page
// reads is followed (18.3). Each copy is kept in step with the value it was answered from: the value
// where the version it holds is not the server's, and the writes of each patch over it (18.6, 18.11).

import { PARKED_ADDRESS, SOCKET_ADDRESS } from '#shared/ADDRESSES.ts'
import {
    type Answer,
    answerFrom,
    answerOf,
    noAnswer,
} from '#shared/answerOf.ts'
import { applyPatch, patchedCopy } from '#shared/applyPatch.ts'
import { HYDRATE_LOG } from '#shared/log.ts'
import { LONGEST_DELAY } from '#shared/LONGEST_DELAY.ts'
import { mounted } from '#shared/mount.ts'
import { MUX_FOLLOWS } from '#shared/MUX_FOLLOWS.ts'
import type { BrowserFrame, ServerFrame } from '#shared/muxFrames.ts'
import { PARKED_HEADER } from '#shared/PARKED_HEADER.ts'
import { onPrincipalRotated } from '#shared/principalRotated.ts'
import { canonicalKey } from '#shared/reactive/argsContract.ts'
import { type Reactive } from '#shared/reactive/index.ts'
import { patchEpoch, writtenSince } from '#shared/reactive/patchMarks.ts'
import {
    heldGenerationOf,
    isSubscribed,
    loadOf,
    patchInto,
    produceInto,
    writtenLocally,
} from '#shared/reactive/producer.ts'
import { unrefTimer } from '#shared/reactive/unrefTimer.ts'
import type { RpcRequest } from '#shared/rpcRequest.ts'

import { undelivered, whenDelivered } from './outboxQueue.ts'
import { RetryTimer } from './RetryTimer.ts'

const RETRY_FLOOR_MS = 250
const RETRY_CEILING_MS = 10_000

/** 18.48 — how often the follows are swept for a copy nothing has read since the sweep before. */
const UNREAD_SWEEP_MS = 30_000

/**
 * A handler followed over the socket mux, its copy the `Rpc`'s entry for these args.
 *
 * 18.3 — beside the sockets on the same mux. The copy is reached through `entry` — a lookup by
 * then, the follow starting once it has loaded. STATE, NOT A LOG: it names the version it holds
 * (18.9) and takes whatever value it is sent (18.10).
 */
class Following {
    id: number
    /** The mux it was subscribed on, which unfollows it. */
    mux: Mux
    address: string
    args: unknown
    version: number | undefined
    entry: () => unknown
    expiry: ReturnType<typeof setTimeout> | undefined
    // 18.21 — WHERE THE COPY WAS LAST IN STEP: the generation it stood at, which a `set` or a new
    // load moves, and the patch epoch then, which a local `s.patch` writes past on what it holds.
    generation: number | undefined
    epoch: number
    // 18.48 — the copy as it was last in step, asked without a reach whether anything reads it, and
    // whether the last sweep found nothing did.
    copy: unknown
    unread: boolean

    constructor(
        mux: Mux,
        address: string,
        args: unknown,
        version: number | undefined,
        entry: () => unknown,
    ) {
        this.id = mux.nextId++
        this.mux = mux
        this.address = address
        this.args = args
        this.version = version
        this.entry = entry
        this.expiry = undefined
        this.generation = undefined
        this.epoch = 0
        this.copy = undefined
        this.unread = false
    }

    /** Marks the copy in step as it stands, its load in flight included. */
    inStep(): void {
        const copy = this.entry()
        this.copy = copy
        this.generation = loadOf(copy) ?? heldGenerationOf(copy)
        this.epoch = patchEpoch()
    }

    /** Whether the copy was written to since it was last in step. 18.21. */
    diverged(copy: unknown): boolean {
        if (heldGenerationOf(copy) !== this.generation) return true
        return writtenSince((copy as Reactive<unknown>).peek(), this.epoch)
    }

    /**
     * Marks the copy stale once `lifeMs` runs out.
     *
     * 18.14 — the life is what is left of the production's own on the server (21.8). Stale rather
     * than dropped: it goes on being served until a read or a probe runs the producer (7.17). The
     * later answer's timer replaces the earlier, and an answer naming no life is bounded by
     * `invalidate` alone (21.17).
     */
    expireAfter(lifeMs: number | undefined): void {
        clearTimeout(this.expiry)
        this.expiry =
            lifeMs === undefined
                ? undefined
                : setTimeout(
                      () => (this.entry() as Reactive<unknown>).invalidate(),
                      // Past it `setTimeout` fires at once, and each answer that landed was read again.
                      Math.min(lifeMs, LONGEST_DELAY),
                  )
    }

    frame(): BrowserFrame {
        return {
            op: 'sub',
            id: this.id,
            address: this.address,
            args: this.args,
            version: this.version,
        }
    }

    receive(frame: ServerFrame): void {
        const copy = this.entry() as Reactive<unknown>
        // 18.35 — A COPY WRITTEN HERE WAITS OUT THE CALLS THAT WROTE IT: what the server sends before
        // they are delivered is the value without them, and taking it would undo what is on screen.
        if (
            (frame.op === 'value' || frame.op === 'patch') &&
            writtenLocally(copy) &&
            undelivered() !== 0
        )
            return
        if (frame.op === 'value') {
            this.version = frame.version
            // 18.10 — the server's value is the copy's producer's, not a write made here (3.11).
            produceInto(copy, frame.value)
            this.inStep()
        } else if (frame.op === 'patch') {
            // 18.12 — WRITES MADE OVER ANOTHER VERSION WOULD LAND SOMEWHERE ELSE, and 18.21 over a
            // copy written to here, so the copy reads the value again instead, and the answer's
            // version puts it back in step (18.9).
            if (this.version !== frame.base || this.diverged(copy))
                copy.refresh()
            else {
                this.version = frame.version
                // 18.49 — A PRODUCTION'S DIFF IS A NEW VALUE, as it was on the server: what a
                // reader took from the copy before is left as it was. An `s.patch`'s writes go
                // into the value held, as 5.7 wrote them there.
                if (frame.replaced === true)
                    produceInto(copy, patchedCopy(copy.peek(), frame.ops ?? []))
                else
                    patchInto(copy, (value) =>
                        applyPatch(value, frame.ops ?? []),
                    )
                this.inStep()
            }
        } else if (frame.op === 'invalidate') copy.invalidate()
        else if (frame.op === 'refresh') copy.refresh()
        else if (frame.op === 'error')
            HYDRATE_LOG.warning('a handler refused to be followed', frame.error)
    }
}

const ENCODER = new TextEncoder()

/**
 * The http request that takes the answer parked under `token` at the app the socket `mux` is to: the
 * token in its header, never its URL (16.99).
 */
function parkedRequest(mux: string, token: string): RpcRequest {
    const url = new URL(mounted(PARKED_ADDRESS), mux)
    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:'
    return {
        method: 'GET',
        url: url.href,
        body: undefined,
        init: {
            method: 'GET',
            cache: 'no-store',
            headers: { [PARKED_HEADER]: token },
        },
        key: '',
    }
}

/**
 * A streaming `GET`'s call read over the mux, as the http answer it stands in for is read: settled
 * with its head as an `Answer`, whose body is then fed the text each `lines` frame carries.
 *
 * 16.93. `undefined` is the call sent back to http (`MuxStream`'s `http`).
 */
class MuxStream {
    id: number
    url: string
    // Whether the frame naming it went out over the socket standing now.
    sent: boolean
    settle: (answer: Answer | Promise<Answer> | undefined) => void
    // The body its head opened, once it has; `null` while it has not.
    body: ReadableStreamDefaultController<Uint8Array> | null
    // What a connection opened again does with it: after it closed (16.95), its read carried on where it
    // can be (18.50), and under another caller (18.25) a new run in place of this one.
    restart: (sameCaller: boolean) => void
    // Whether the caller it is answered as is still who is signed in.
    sameCaller: boolean
    // The address of the socket it is read over, and the load's own signal.
    mux: string
    signal: AbortSignal | undefined
    // 16.99 — the token of the parked answer it takes, sent beside its address rather than in it.
    token: string | undefined
    // 18.50 — the last entry its copy holds, of the read it carries on.
    held: string | undefined

    constructor(
        id: number,
        url: string,
        settle: (answer: Answer | Promise<Answer> | undefined) => void,
        restart: (sameCaller: boolean) => void,
        mux: string,
        signal: AbortSignal | undefined,
        token: string | undefined,
        held: string | undefined,
    ) {
        this.held = held
        this.sameCaller = true
        this.mux = mux
        this.signal = signal
        this.token = token
        this.id = id
        this.url = url
        this.sent = false
        this.settle = settle
        this.body = null
        this.restart = restart
    }

    frame(): BrowserFrame {
        return {
            op: 'stream',
            id: this.id,
            url: this.url,
            token: this.token,
            held: this.held,
        }
    }

    /** Takes a frame of its answer; returns whether the stream is over. */
    receive(frame: ServerFrame, cancel: () => void): boolean {
        if (frame.op === 'lines') {
            this.body?.enqueue(ENCODER.encode(frame.lines ?? ''))
            return false
        }
        if (frame.op === 'head' && frame.head !== undefined) {
            const head = frame.head
            const ok = head.status >= 200 && head.status < 300
            const body = ok
                ? new ReadableStream<Uint8Array>({
                      start: (controller) => {
                          this.body = controller
                      },
                      // A reader that stopped — an invalidate discarding the run (7.15) — ends it there.
                      cancel,
                  })
                : (head.text ?? '')
            this.settle(
                answerFrom(
                    new Response(head.status === 204 ? null : body, {
                        status: head.status,
                        statusText: head.statusText,
                        headers: head.headers,
                    }),
                    undefined,
                    true,
                ),
            )
            return !ok
        }
        if (frame.op === 'end') this.body?.close()
        // A body that broke reads as a connection that broke, as a fetch's would.
        else if (frame.op === 'error' && this.body !== null)
            this.body.error(new TypeError('the stream broke'))
        // 16.94 — AN ANSWER THE MUX BEGAN AND COULD NOT CARRY is taken over http by its token, the
        // run that made it going on; one it never began is the call's to make there.
        else if (frame.op === 'http')
            this.settle(
                frame.http === undefined
                    ? undefined
                    : answerOf(
                          parkedRequest(this.mux, frame.http),
                          true,
                          this.signal,
                      ),
            )
        // A failure before its head is no answer (16.79), and never a second run of the handler.
        else this.settle(noAnswer())
        return true
    }

    /** Its connection is gone: no answer where it had none (16.79), and a broken body where it had one. */
    lost(): void {
        if (this.body === null) this.settle(noAnswer())
        else this.body.error(new TypeError('the connection to the mux closed'))
    }
}

/** One web socket carrying every followed `GET` under one address, and every streaming one read. */
class Mux {
    url: string
    socket: WebSocket | null
    subscriptions: Map<number, Following>
    streams: Map<number, MuxStream>
    nextId: number
    backoff: RetryTimer

    constructor(url: string) {
        this.url = url
        this.socket = null
        this.subscriptions = new Map()
        this.streams = new Map()
        this.nextId = 1
        this.backoff = new RetryTimer(RETRY_FLOOR_MS, RETRY_CEILING_MS, () =>
            this.connect(),
        )
        onPrincipalRotated(() => this.reopen(), true)
        this.backoff.whenReachable(() => this.redial())
    }

    /** Whether anything here is waiting on an open socket. */
    private wanted(): boolean {
        return this.subscriptions.size !== 0 || this.streams.size !== 0
    }

    /** Opens a closed socket now, in place of the retry waiting out its backoff. */
    redial(): void {
        if (this.socket !== null || !this.wanted()) return
        this.backoff.cancel()
        this.connect()
    }

    /**
     * Opens the socket again, so its upgrade carries the cookie as it now stands: a connection is
     * answered as the caller it opened as (18.16), and a sign-in or sign-out has changed who that is.
     */
    reopen(): void {
        for (const stream of this.streams.values()) stream.sameCaller = false
        const socket = this.socket
        if (socket === null) return
        socket.onopen = null
        socket.onmessage = null
        socket.onclose = null
        socket.close()
        this.socket = null
        // 16.93 — A STREAM ANSWERING THE CALLER IT OPENED AS is run again as the one it is now, and
        // one that had not begun is sent again as it was.
        for (const stream of this.streams.values()) stream.sent = false
        this.restartBegun()
        if (this.wanted()) this.connect()
    }

    /** Runs again each stream that had begun on a socket gone since: carried on (18.50), or a new run (9.7). */
    private restartBegun(): void {
        for (const stream of this.streams.values()) {
            if (stream.sent || stream.body === null) continue
            this.streams.delete(stream.id)
            stream.restart(stream.sameCaller)
            stream.body.close()
        }
    }

    /**
     * Reads the streaming `GET` at `url` over the socket: settles with its answer as its head lands,
     * or `undefined` where it is to be called over http instead. 16.93.
     *
     * 16.79 — OFFLINE, OR A SOCKET THAT CLOSES before the head, is no answer, as a fetch's would be.
     */
    stream(
        url: string,
        signal: AbortSignal | undefined,
        restart: (sameCaller: boolean) => void,
        token: string | undefined,
        held: string | undefined,
    ): Promise<Answer | undefined> {
        if (this.socket?.readyState !== WebSocket.OPEN && !navigator.onLine)
            return Promise.resolve(noAnswer())
        return new Promise((settle, fail) => {
            const stream = new MuxStream(
                this.nextId++,
                url,
                settle,
                restart,
                this.url,
                signal,
                token,
                held,
            )
            this.streams.set(stream.id, stream)
            // 16.48 — the load's own ending: the server stops it, and the read throws as a fetch's.
            signal?.addEventListener(
                'abort',
                () => {
                    if (!this.streams.delete(stream.id)) return
                    this.unsubscribe(stream)
                    if (stream.body === null) fail(signal.reason)
                    else stream.body.error(signal.reason)
                },
                { once: true },
            )
            if (this.socket?.readyState === WebSocket.OPEN) this.send(stream)
            else this.connect()
        })
    }

    /** Stops following `id`, telling the server where the socket is open. */
    unfollow(id: number): void {
        if (this.subscriptions.delete(id)) this.sendUnsub(id)
    }

    private send(stream: MuxStream): void {
        stream.sent = true
        this.socket?.send(JSON.stringify(stream.frame()))
    }

    private unsubscribe(stream: MuxStream): void {
        if (stream.sent) this.sendUnsub(stream.id)
    }

    private sendUnsub(id: number): void {
        if (this.socket?.readyState === WebSocket.OPEN)
            this.socket.send(JSON.stringify({ op: 'unsub', id }))
    }

    /**
     * Registers a subscription and sends it, opening the socket where it is not open.
     *
     * A subscription is never queued: `onopen` sends every one standing, so one registered before
     * the socket opens goes out with them.
     */
    subscribe(subscription: Following): void {
        this.subscriptions.set(subscription.id, subscription)
        if (this.socket?.readyState === WebSocket.OPEN)
            this.socket.send(JSON.stringify(subscription.frame()))
        else this.connect()
    }

    connect(): void {
        if (this.socket !== null) return
        const socket = new WebSocket(this.url)
        this.socket = socket
        socket.onopen = () => {
            this.backoff.reset()
            // Every subscription again, carrying the version it holds (18.9).
            for (const each of this.subscriptions.values())
                socket.send(JSON.stringify(each.frame()))
            this.restartBegun()
            for (const stream of this.streams.values())
                if (!stream.sent) this.send(stream)
        }
        // THE CLOSE THAT FOLLOWS IS WHAT RETRIES; an error left unhandled is only noise on top of it.
        socket.onerror = () => {}
        socket.onmessage = (event) =>
            this.receive(JSON.parse(String(event.data)) as ServerFrame)
        socket.onclose = () => {
            this.socket = null
            // 16.95 — A STREAM THAT HAD BEGUN WAITS FOR THE SOCKET, its body left open: its copy serves
            // the chunks it holds, busy, until the socket is back and it is run again.
            for (const stream of this.streams.values()) {
                stream.sent = false
                if (stream.body !== null) continue
                this.streams.delete(stream.id)
                stream.lost()
            }
            // 18.34 — OFFLINE, AN ATTEMPT CANNOT SUCCEED, so none is armed: coming online redials.
            if (this.wanted() && navigator.onLine) this.backoff.later()
        }
    }

    receive(frame: ServerFrame): void {
        const stream = this.streams.get(frame.id)
        if (stream === undefined) {
            this.subscriptions.get(frame.id)?.receive(frame)
            return
        }
        const cancel = (): void => {
            if (this.streams.delete(stream.id)) this.unsubscribe(stream)
        }
        if (stream.receive(frame, cancel)) this.streams.delete(stream.id)
    }

    /** Lets go of every subscription, stream and the socket, so a sign-in or a retry reaches nothing. */
    dispose(): void {
        this.backoff.cancel()
        this.subscriptions.clear()
        const streams = [...this.streams.values()]
        this.streams.clear()
        for (const stream of streams) stream.lost()
        this.reopen()
    }
}

const MUXES = new Map<string, Mux>()

/**
 * The mux a handler's address is carried over, made on first use.
 *
 * `SOCKET_ADDRESS` under the app's mount, so an app under a sub-path opens its own — at the
 * address's own origin where it names one, and the page's where it is a path.
 */
function muxFor(address: string): Mux {
    const url = new URL(
        mounted(SOCKET_ADDRESS),
        URL.canParse(address) ? address : location.href,
    )
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    let mux = MUXES.get(url.href)
    if (mux === undefined) {
        // Heard from the first follow on, which is the first copy it could read again.
        if (MUXES.size === 0) whenDelivered(readAgainWritten)
        mux = new Mux(url.href)
        MUXES.set(url.href, mux)
    }
    return mux
}

/**
 * The follow standing per handler and args, until 18.48's sweep lets go of one nothing reads.
 *
 * One however often the entry loads. A later answer names a later version, which is what a
 * reconnect then names (18.9).
 */
const FOLLOWING = new Map<string, Following>()

/**
 * Forgets every mux and follow this page opened, their timers and sockets with them.
 *
 * A page never does; a test process outlives one, and a later file's sign-in (18.25) would reopen
 * every mux an earlier file left standing.
 */
export function resetSocketWire(): void {
    for (const following of FOLLOWING.values()) clearTimeout(following.expiry)
    FOLLOWING.clear()
    clearTimeout(sweep)
    sweep = undefined
    for (const mux of MUXES.values()) mux.dispose()
    MUXES.clear()
}

/**
 * Reads again every followed copy written here, once the outbox holds no call waiting.
 *
 * 18.35 — the server's value, with every queued call that was delivered in it and none of one it
 * refused. Every such copy, not only one a frame was held back from: a refused call may have left
 * the server with nothing to send.
 */
function readAgainWritten(): void {
    for (const following of FOLLOWING.values()) {
        const copy = following.entry() as Reactive<unknown>
        if (writtenLocally(copy)) copy.refresh()
    }
}

/**
 * The streaming `GET` `url` names, read over the mux `address` is carried over: its answer, or
 * `undefined` where it is to be called over http. `restart` carries its copy on or runs it again, once
 * the connection it was read over is open again (16.95, 18.25), and `held` is what it holds then (18.50).
 */
export function streamOverMux(
    address: string,
    url: string,
    signal: AbortSignal | undefined,
    restart: (sameCaller: boolean) => void,
    held: string | undefined,
): Promise<Answer | undefined> {
    return muxFor(address).stream(url, signal, restart, undefined, held)
}

/**
 * The rest of an early-called stream, parked under `token` once its first chunk went over http: read
 * over the mux `address` is carried over, or over http where the mux sends it back. 16.97.
 */
export async function continueOverMux(
    address: string,
    token: string,
    signal: AbortSignal | undefined,
    restart: (sameCaller: boolean) => void,
): Promise<Answer> {
    const mux = muxFor(address)
    const parked = parkedRequest(mux.url, token)
    return (
        (await mux.stream(parked.url, signal, restart, token, undefined)) ??
        (await answerOf(parked, true, signal))
    )
}

/**
 * Follows a loaded `GET`'s copy over the mux, raising its version and resetting its expiry.
 *
 * `version` and `lifeMs` are what the answer named, read off its headers by the wire.
 */
export function followRpc(
    address: string,
    args: unknown,
    version: number | undefined,
    lifeMs: number | undefined,
    entry: () => unknown,
): void {
    const key = followKey(address, args)
    let following = FOLLOWING.get(key)
    if (following === undefined) {
        const mux = muxFor(address)
        following = new Following(mux, address, args, version, entry)
        FOLLOWING.set(key, following)
        mux.subscribe(following)
        sweepLater()
    } else if (version !== undefined && (following.version ?? 0) < version)
        // 18.7 — versions only rise, so the larger is the later.
        following.version = version
    // IN STEP AS THE ANSWER THIS FOLLOWS LANDS, at its load's generation. A turn later rather than
    // now: an answer that had already arrived lands while its entry is still being built, and a reach
    // of the entry from here would build a second one, which fetches.
    const stepping = following
    queueMicrotask(() => stepping.inStep())
    following.expireAfter(lifeMs)
}

/** Stops following the copy for `address` and `args`, which `followRpc` started. */
function unfollowRpc(address: string, args: unknown): void {
    const key = followKey(address, args)
    const following = FOLLOWING.get(key)
    if (following === undefined) return
    unfollowAt(key, following)
}

function unfollowAt(key: string, following: Following): void {
    FOLLOWING.delete(key)
    clearTimeout(following.expiry)
    following.mux.unfollow(following.id)
}

/** `FOLLOWING`'s key for the copy of `address` at `args`. */
function followKey(address: string, args: unknown): string {
    return `${address} ${canonicalKey(args)}`
}

let sweep: ReturnType<typeof setTimeout> | undefined

/** Arms the next sweep, where none is armed and anything is followed. */
function sweepLater(): void {
    if (sweep !== undefined || FOLLOWING.size === 0) return
    sweep = setTimeout(() => {
        sweep = undefined
        sweepFollows()
        sweepLater()
    }, UNREAD_SWEEP_MS)
    unrefTimer(sweep)
}

/**
 * 18.48 — A COPY NOTHING READS IS NOT FOLLOWED: one nothing subscribed to at this sweep or the one
 * before is let go, and left stale, so the read that comes back fetches it — and follows it again.
 * Two sweeps rather than one, so a copy read again a moment after it was let go of is not fetched
 * twice: an answer awaited before what reads it has mounted.
 */
export function sweepFollows(): void {
    for (const [key, following] of FOLLOWING) {
        const copy = following.copy
        // Not in step yet: its answer is still landing.
        if (copy === undefined || isSubscribed(copy)) {
            following.unread = false
            continue
        }
        if (!following.unread) {
            following.unread = true
            continue
        }
        unfollowAt(key, following)
        ;(copy as Reactive<unknown>).invalidate()
    }
}

// 18.36 — a handler abide mounts itself is followed through these, where this module is loaded.
MUX_FOLLOWS.follow = followRpc
MUX_FOLLOWS.unfollow = unfollowRpc

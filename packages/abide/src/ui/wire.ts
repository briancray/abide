// 16.28 — A HANDLER, AS A BROWSER HOLDS IT. What a page imported as `getInvoice` is, in the bundle,
// `wire('GET', '/invoices/getInvoice')`: the same declaration the server made, over a
// body that fetches rather than one that reads the database. So it is the same `Rpc` — the call
// hands back a `Reactive`, the keyed face narrows by args, a mutation's `ttl` is 0 (16.7), and a
// refusal narrows through `isError` — because it is built by the one `declare` both seams share.
//
// 41.21 — A CALL THE PAGE ALREADY STARTED IS TAKEN, NOT MADE AGAIN. A server-rendered page's early-call
// script (41.20) sent this page's calls while the body was still arriving; the first reach of each
// takes its answer — at once where it has arrived and the server painted it settled, which lands the
// value in the same run as hydration's setup (41.25, 41.27) — and every reach after that fetches, a refresh
// being a new call.
//
// 18.3, 18.9 — EVERY `GET` LOADED IS FOLLOWED over the mux, naming the version its answer carried:
// a trigger on the server reaches the copy for these args, and a `global` value's changes arrive as
// values the copy takes (18.10) — until nothing has read the copy for a while (18.48).
//
// An entry of its own (`@abide/abide/wire`) rather than a name on the runtime barrel: only a generated
// wrapper imports it, and a page with no handler pays nothing for it.

import {
    type Answer,
    answered,
    answerFrom,
    answerOf,
    noAnswer,
    unanswered,
} from '#shared/answerOf.ts'
import { ARGS_DOCUMENT } from '#shared/ARGS_DOCUMENT.ts'
import { CONTINUE_KEY } from '#shared/CONTINUE_KEY.ts'
import type { CopyOptions } from '#shared/CopyOptions.ts'
import { isFailed, orThrow } from '#shared/Failed.ts'
import { answerChunks } from '#shared/framing.ts'
import { HandlerRoute } from '#shared/HandlerRoute.ts'
import { heldPosition } from '#shared/heldPosition.ts'
import type { JsonValue } from '#shared/JsonValue.ts'
import { standForLoadCall, startingLoadCall } from '#shared/loadCall.ts'
import { randomToken } from '#shared/randomToken.ts'
import { diffOps } from '#shared/reactive/diffOps.ts'
import { deepEqual, keyedValue } from '#shared/reactive/index.ts'
import {
    declareDefaults,
    type Defaults,
} from '#shared/reactive/parameterDefaults.ts'
import type { PatchOp } from '#shared/reactive/patchLog.ts'
import { closedRun, standIn } from '#shared/reactive/producer.ts'
import { type CallOptions, declare, type Method } from '#shared/rpc.ts'
import {
    patchRequest,
    type RpcRequest,
    rpcRequest,
} from '#shared/rpcRequest.ts'
import { startedEarly, takeLandedCall } from '#shared/takeEarlyCall.ts'
import { writeArgs, type WriteOptions } from '#shared/writeArgs.ts'

import { enqueue, undelivered } from './outboxQueue.ts'
import { RetryTimer } from './RetryTimer.ts'
import { continueOverMux, followRpc, streamOverMux } from './socketWire.ts'

/** The browser's `Rpc` for a handler: the server's declaration over a body that fetches. */
export function wire(
    // 16.111 — the verb its call sends, or every verb it answers, that one first.
    verbs: Method | readonly Method[],
    address: string,
    // 18.4 — what the build read off the handler's declaration.
    options?: CopyOptions,
    // 11.29 — and the defaults its parameter writes, which the copy keys by as the server does.
    defaults?: Defaults,
    // 19.28 — and, for a mutation, the JSON Schema the build read for its args, which a `form` checks.
    document?: JsonValue,
): unknown {
    const methods: readonly Method[] =
        typeof verbs === 'string' ? [verbs] : verbs
    const method = methods[0] as Method
    // 16.9 — the handler's route, compiled once for every call through the copy.
    const route = new HandlerRoute(address)
    // 16.80 — the requests this page has had an answer to, whose next load asks past every cache.
    // A first load is the worker's to answer from its copy, where one answers this page: anywhere
    // else the cache below is the browser's, which would hand back a week-stale answer as the server's.
    const answeredOnce = new Set<string>()
    const requestOf = (
        args: Record<string, unknown> | undefined,
        idempotencyKey?: string,
    ) => {
        const request = rpcRequest(
            method,
            route,
            args,
            'no-cache',
            idempotencyKey,
        )
        if (
            !answeredOnce.has(request.key) &&
            navigator.serviceWorker?.controller
        )
            request.init.cache = 'force-cache'
        return request
    }
    // 16.81 — WHAT STANDS IN FOR A `GET`'s ANSWER, per args, as the last call reaching them gave it:
    // a reload no call starts — a refresh, the network coming back — has no `offline` of its own.
    const standIns = new Map<string, (args: unknown) => unknown>()
    // ONE PARAMETER, so the value is keyed by args whatever the handler declared (16.6's arity rule):
    // an unkeyed handler is reached with no args, which is one key.
    const body = (args: Record<string, unknown> | undefined) => {
        // 16.49, 16.81 — the load's own signal and stand-in, as the call starting it carried them.
        const starting = startingLoadCall()
        const signal = starting.signal
        let offline = starting.offline
        // 16.132 — read here, with the rest of what the call carried, before anything awaits.
        const onprogress = starting.onprogress
        // 16.82, 46.10 — a mutation that may be queued carries the key it is sent under every time.
        const queuedId =
            offline !== undefined && method !== 'GET'
                ? randomToken(16, 'hex')
                : undefined
        const request = requestOf(args, queuedId)
        // A reload no call started — a refresh, or the one `whenOnline` asks — that gets no answer
        // waits before asking again, where asking at once would get none on every tick.
        const reloading = offline === undefined
        if (method === 'GET') {
            if (offline === undefined) offline = standIns.get(request.key)
            else standIns.set(request.key, offline)
        }
        // A STAND-IN IS FOR A COPY HOLDING NOTHING: a reload that gets no answer over one this page
        // already holds keeps serving it (7.4, 7.19) rather than trading it for a default.
        const first = !answeredOnce.has(request.key)
        const standsIn = offline
        if (queuedId !== undefined && standsIn !== undefined)
            return answerOrQueue(
                request,
                {
                    id: queuedId,
                    method,
                    address,
                    url: request.url,
                    args: args as Record<string, JsonValue> | undefined,
                },
                () => standsIn(args),
                standForLoadCall(),
                signal,
                onprogress,
            ).then(({ answer, kept, value }) => {
                if (answer.ok) answeredOnce.add(request.key)
                return kept ? standIn(value) : answered(answer, request)
            })
        const settle = (answer: Answer): unknown => {
            if (answer.ok) answeredOnce.add(request.key)
            if (answer.ok && !answer.kept) retries.delete(request.key)
            if (standsIn !== undefined && unanswered(answer) && first) {
                whenOnline(args, request.key, reloading, answer.retryAt)
                return standIn(standsIn(args))
            }
            follow(args, answer)
            // 16.85 — A COPY THE WORKER KEPT IS NOT THE SERVER'S ANSWER: held as written here, and
            // asked of the network once there is one.
            if (answer.kept) {
                whenOnline(args, request.key, false, undefined)
                return standIn(answered(answer, request))
            }
            return answered(answer, request)
        }
        const answer = answerOf(request, false, signal, onprogress)
        return answer instanceof Promise ? answer.then(settle) : settle(answer)
    }
    // 16.81, 16.85 — A COPY HOLDING A STAND-IN ASKS THE NETWORK AGAIN once there is one: now, past the
    // landing, where the browser says it is online, and when it says so otherwise — and backing off as
    // every retry does (`retryWait`) where the load that got no answer was itself a reload, or the key
    // was asked again already: a worker's copy answering for a server that is down asked on every tick.
    // One reload armed a key, however many loads went unanswered before it fires.
    const armed = new Set<string>()
    const retries = new Map<string, RetryTimer>()
    const whenOnline = (
        args: unknown,
        key: string,
        reloading: boolean,
        notBefore: number | undefined,
    ): void => {
        if (method !== 'GET' || armed.has(key)) return
        armed.add(key)
        const again = (): void => {
            armed.delete(key)
            entryOf(args).refresh()
        }
        const asked = retries.get(key)
        const retry =
            asked ??
            new RetryTimer(UNANSWERED_FLOOR_MS, UNANSWERED_CEILING_MS, again)
        retries.set(key, retry)
        if (!navigator.onLine) addEventListener('online', again, { once: true })
        else if (reloading || asked !== undefined) retry.later(notBefore)
        else setTimeout(again)
    }
    // 16.32 — A STREAMING HANDLER'S COPY IS A STREAM OF ITS OWN, whose chunks land as the answer's
    // lines arrive: collected into one value, a page reading it showed nothing until the handler's
    // last chunk. A refusal is thrown, which is how a stream refuses (9.6).
    const streamed = async function* (
        args: Record<string, unknown> | undefined,
        request: ReturnType<typeof requestOf>,
    ): AsyncGenerator<unknown> {
        // 16.49 — read on the first line: the core's pump takes the first step inside the reach, so
        // this runs while the call that started the load still has its signal set.
        const { signal, onprogress } = startingLoadCall()
        // 18.50 — the log its entries are of, where they are numbered, and the last one landed: what a
        // read cut by the connection's close is carried on past, in the run it is already.
        let log: string | undefined
        let last = 0
        let dropped = false
        const again = (): void => entryOf(args).refresh()
        const restart = (sameCaller: boolean): void => {
            if (sameCaller && log !== undefined) dropped = true
            else again()
        }
        for (let resuming = false; ; resuming = true) {
            // 16.93 — A `GET` IS READ OVER THE MUX, holding no http connection while it streams, save
            // one the page's early-call script already started (41.20, 16.97) and one the mux sends back.
            const muxed =
                method === 'GET' && (resuming || !startedEarly(request.key))
                    ? await streamOverMux(
                          address,
                          request.url,
                          signal,
                          restart,
                          resuming
                              ? heldPosition(log as string, last)
                              : undefined,
                      )
                    : undefined
            // Another log, or an answer only http can carry, is read from its start.
            if (
                resuming &&
                (muxed === undefined || (muxed.ok && muxed.log !== log))
            ) {
                void muxed?.body?.cancel()
                return again()
            }
            const answer =
                muxed ?? (await answerOf(request, true, signal, onprogress))
            if (!resuming) {
                if (answer.ok) answeredOnce.add(request.key)
                follow(args, answer)
                log = answer.log
            }
            if (answer.body === undefined || answer.body === null) {
                const value = orThrow(answered(answer, request))
                if (Array.isArray(value)) yield* value
                return
            }
            // 16.97 — THE EARLY CALL HANDS THE REST TO THE MUX in its last line, which is read to the
            // end of its body rather than cancelled, so the http leg finishes as an answer does.
            let body: Answer = answer
            while (body.body !== undefined && body.body !== null) {
                let token: string | undefined
                try {
                    for await (const chunk of answerChunks(
                        body.body,
                        body.framing,
                    )) {
                        const continuation = continuationOf(chunk)
                        if (continuation === undefined) {
                            if (log !== undefined)
                                last = (chunk as { seq: number }).seq
                            yield chunk
                        } else token = continuation
                    }
                } catch (refused) {
                    // 58.15 — what it was carried on past was let go: read again from its start.
                    if (resuming && isFailed(refused) && refused.status === 410)
                        return again()
                    throw refused
                }
                if (token === undefined) break
                body = await continueOverMux(address, token, signal, restart)
                if (body.body === undefined || body.body === null)
                    orThrow(answered(body, request))
            }
            if (!dropped) return
            dropped = false
        }
    }
    // 18.3, 18.9 — the version the answer named, and 18.14 — the `max-age` left of its life, where
    // it named one: `max-age=0` is a life the server rounded down to nothing, and stale now.
    //
    // 18.24 — A REFUSAL IS NOT FOLLOWED: the mux answers in the scope its upgrade carried (18.16),
    // so a caller signed out since would be fed what this answer just refused it. Nor a binary,
    // which the mux's JSON frames cannot carry.
    const follow = (args: unknown, answer: Answer): void => {
        if (method === 'GET' && answer.followable)
            followRpc(address, args, answer.version, answer.life, () =>
                entryOf(args),
            )
    }
    // A KEYED VALUE OF ITS OWN where the handler's declares what its copy behaves by, so every entry —
    // the copy a page walks — carries it: its key (32.32), its tags (11.43) and its comparator (5.3). A `GET` alone: a mutation's value is written and read once.
    // 41.33 — A STREAM THE SERVER PAINTED CLOSED LANDS CLOSED, in the run that reaches it, as an answer
    // painted settled lands settled: its run had ended before the page was answered, and hydration
    // waited for its whole transcript (41.25). Read through `streamed`, it was in flight at adopt,
    // and every region painted from its end was rebuilt from the start (41.24).
    const paintedOrStreamed = (args: Record<string, unknown> | undefined) => {
        const request = requestOf(args)
        const early = takeLandedCall(request.key)
        if (early === undefined) return streamed(args, request)
        const answer = answerFrom(
            early.response as Response,
            early.bytes,
            false,
        ) as Answer
        if (answer.ok) answeredOnce.add(request.key)
        follow(args, answer)
        const value = answered(answer, request)
        if (isFailed(value)) return value
        return closedRun(Array.isArray(value) ? value : [])
    }
    const produce = options?.stream === true ? paintedOrStreamed : body
    if (defaults !== undefined) declareDefaults(produce, defaults)
    // A `GET`'S ENTRY IS LOOKED UP BY ITS FOLLOW through the value, not the `Rpc`: a call made with no
    // signal pins the load it reaches (16.48), and a frame from the server would pin one a page was
    // still free to abort. A mutation's is `declare`'s to make, which is where its `ttl` of 0 is.
    const value =
        method === 'GET'
            ? keyedValue(
                  produce,
                  options === undefined ? undefined : copyOptions(options),
              )
            : produce
    // A GET's entry for `args`, which `whenOnline`, `streamed` and `follow` reach again.
    const entryOf = (args: unknown): { refresh(): void } =>
        (value as (args: unknown) => { refresh(): void })(args)
    // Typed as the body either way: `declare` reads which arm off the brand (16.5), and its types
    // keep a built value off the arms that build one.
    // 16.32 — a call of a copy whose handler streams answers its chunks, as the server's call does.
    const rpc = declare(method, { streams: options?.stream === true })(
        value as typeof produce,
    )
    // 16.9 — the address `rpc.url` and `rpc.raw` build on.
    rpc.address = address
    rpc.methods = methods
    // 16.116, 16.117 — EACH WRITE OF THE SERVER'S FACE IS A MEMBER HERE TOO, sending its verb: a held
    // value's `set` and `patch` shown on this page's copy at once, the rest answered and then read
    // again.
    const faces = options?.faces ?? valueFaces(methods)
    if (faces !== undefined)
        sendsMembers(
            rpc as unknown as WrittenCopy,
            faces,
            options?.faces === undefined || options.held === true,
            methods,
            route,
            address,
        )
    if (document !== undefined)
        (rpc as unknown as Record<typeof ARGS_DOCUMENT, JsonValue>)[
            ARGS_DOCUMENT
        ] = document
    return rpc
}

/** What `sendsMembers` reaches of a copy: its writes, its reload and its value now. */
type WrittenCopy = Record<string, unknown> & {
    set(...given: unknown[]): void
    patch(...given: unknown[]): void
    refresh(): void
    (): PromiseLike<unknown>
}

/** 16.115 — a plain value's writes, where the build wrote no faces: `set` and `patch`, as it answers them. */
function valueFaces(
    methods: readonly Method[],
): Record<string, Method> | undefined {
    const faces: Record<string, Method> = {}
    if (methods.includes('PUT')) faces.set = 'PUT'
    if (methods.includes('PATCH')) faces.patch = 'PATCH'
    return Object.keys(faces).length === 0 ? undefined : faces
}

/**
 * 16.116, 16.117 — each member of `faces` sends its verb with what it was given, among the verbs the
 * `rpc` answers. A held value's `set` and `patch` write this page's copy at once — a `patch` sending
 * the JSON Patch it made — and the copy then holds what the server answered, or is read again where
 * it refused. Every other member answers the server's answer, and the copy is read again after it.
 */
function sendsMembers(
    copy: WrittenCopy,
    faces: Readonly<Record<string, Method>>,
    held: boolean,
    methods: readonly Method[],
    route: HandlerRoute,
    address: string,
): void {
    const setHere = copy.set.bind(copy)
    const patchHere = copy.patch.bind(copy)
    // Taken before the loop: a memo whose `methods` names `POST` has a `refresh` face, and a reload
    // read off `copy` after it was replaced would send the face again.
    const refreshHere = copy.refresh.bind(copy)
    // Through `answerOf`, as every call is: a principal the member rotated reaches every tab
    // (26.24), and no answer is a 503 (16.79).
    const answeredBy = async (
        request: RpcRequest,
        options?: WriteOptions,
    ): Promise<unknown> =>
        orThrow(
            answered(
                await answerOf(
                    request,
                    false,
                    options?.signal,
                    options?.onprogress,
                ),
                request,
            ),
        )
    const send = async (
        verb: Method,
        body: Record<string, unknown>,
        options?: WriteOptions,
    ): Promise<unknown> => {
        const offline = options?.offline
        // 46.10, 46.23 — one that may be queued carries its key from its first send.
        const id = offline === undefined ? undefined : randomToken(16, 'hex')
        const request = rpcRequest(verb, route, body, 'no-store', id)
        // 16.144 — an `Rpc`'s own way with a mutation no server answered (16.81-16.83): never a load of
        // the copy, which would join two writes given the same thing.
        if (offline !== undefined) {
            const { answer, kept, value } = await answerOrQueue(
                request,
                {
                    id: id as string,
                    method: verb,
                    address,
                    url: request.url,
                    args: body as Record<string, JsonValue>,
                },
                () => offline((body.given as unknown[])[0]),
                { value: undefined },
                options?.signal,
                options?.onprogress,
            )
            return kept ? value : orThrow(answered(answer, request))
        }
        return answeredBy(request, options)
    }
    // 16.116, 16.117 — a held write keeps what the server answered, and reads again where it failed.
    const sendHeld = (sent: Promise<unknown>, args: unknown[]): void => {
        void sent.then(
            (value) => setHere(...args, value),
            () => refreshHere(),
        )
    }
    for (const member in faces) {
        const verb = faces[member] as Method
        if (!methods.includes(verb)) continue
        if (held && member === 'set')
            copy.set = (...given: unknown[]): void => {
                setHere(...given)
                const args = given.slice(0, -1)
                sendHeld(send(verb, { given }), args)
            }
        else if (held && member === 'patch')
            copy.patch = (...given: unknown[]): void => {
                const mutate = given.at(-1) as (value: unknown) => void
                const args = given.slice(0, -1)
                let ops: PatchOp[] = []
                patchHere(...args, (value: unknown) => {
                    // The value a write reaches is the recording it makes, which is JSON, as the wire is.
                    const before: unknown = JSON.parse(JSON.stringify(value))
                    mutate(value)
                    ops = diffOps(before, value, null)
                })
                if (ops.length === 0) return
                sendHeld(
                    answeredBy(
                        patchRequest(
                            route,
                            args[0] as Record<string, unknown> | undefined,
                            ops,
                        ),
                    ),
                    args,
                )
            }
        else
            copy[member] = (
                written?: unknown,
                options?: WriteOptions,
            ): Promise<unknown> => {
                return send(verb, writeArgs(written, options), options).finally(
                    () => refreshHere(),
                )
            }
        Object.assign(copy[member] as object, { method: verb, address })
    }
}

/**
 * 16.82, 16.83, 46.10 — A MUTATION THAT MAY BE QUEUED: its answer, or `value` standing in for it where
 * no server answered and the outbox kept the call. Behind calls not yet delivered it waits its turn
 * rather than overtaking them.
 */
async function answerOrQueue(
    request: ReturnType<typeof rpcRequest>,
    call: Parameters<typeof enqueue>[0],
    offline: () => unknown,
    standing: { value: unknown },
    signal: AbortSignal | undefined,
    onprogress: CallOptions['onprogress'],
): Promise<{ answer: Answer; kept: boolean; value: unknown }> {
    const answer =
        undelivered() === 0
            ? await answerOf(request, false, signal, onprogress)
            : noAnswer()
    if (!unanswered(answer)) return { answer, kept: false, value: undefined }
    const value = offline()
    return { answer, kept: await enqueue(call, standing, value), value }
}

/** The token a chunk carries where it is an early call's continuation rather than a chunk (16.97). */
function continuationOf(chunk: unknown): string | undefined {
    if (typeof chunk !== 'object' || chunk === null) return undefined
    const token = (chunk as Record<string, unknown>)[CONTINUE_KEY]
    return typeof token === 'string' && Object.hasOwn(chunk, CONTINUE_KEY)
        ? token
        : undefined
}

/** The least and the most a reload that got no answer waits to ask again where the browser says it is online. */
const UNANSWERED_FLOOR_MS = 5_000
const UNANSWERED_CEILING_MS = 60_000

/**
 * The build's copy options as a value takes them, `deepEqual` resolved to its function.
 *
 * Checked against the value's own types where they were written, on the server; here they are data.
 */
function copyOptions(options: CopyOptions): never {
    // `stream`, `faces` and `held` are the wire's to read, and not options a value takes.
    const { identity, stream: _, faces: _faces, held: _held, ...rest } = options
    return (
        identity === 'deepEqual' ? { ...rest, identity: deepEqual } : rest
    ) as never
}

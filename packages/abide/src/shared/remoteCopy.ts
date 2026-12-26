// 16.134 — A HANDLER, AS ANOTHER APP ANSWERS IT: what `handler.at(url)` is. The same declaration
// over a body that sends to the app at `url` rather than reaching the value here — the browser's
// copy (`wire`), less what only a page has: no early call to take, no mux to follow over, no outbox.
// So a call answers and refuses as a browser's does (16.3, 16.8), read by the one classifier
// (`answerFrom`, `answered`).
//
// SENT AT EACH CALL (16.136): nothing here hears the other app change, so a `GET`'s answer is not
// held from one call to the next, as a mutation's never is (16.7).

import { answered, answerFrom, noAnswer } from './answerOf.ts'
import { FACES, PATCHES } from './FACES.ts'
import { orThrow } from './Failed.ts'
import { answerChunks } from './framing.ts'
import { HandlerRoute } from './HandlerRoute.ts'
import { startingLoadCall } from './loadCall.ts'
import { TRACE } from './log.ts'
import { messageOf } from './messageOf.ts'
import type { PatchOp } from './reactive/patchLog.ts'
import type { Method } from './rpc.ts'
import type { Send } from './RPC_SERVER.ts'
import { patchRequest, rawInit, rpcRequest } from './rpcRequest.ts'
import { sentKey } from './sentKey.ts'
import { writeArgs, type WriteOptions } from './writeArgs.ts'

/** What a remote copy is declared with: `declare`, handed in so this module does not import its own importer. */
type Declarer = (
    method: Method,
    copy: { streams: boolean },
) => (body: unknown, options?: unknown) => unknown

/**
 * The handler `method` answers at `address` below the app's root, as the app `base` names answers it,
 * sent through `send` — `base` read at each call, since a stand-in (23.39) is built before the
 * configuration naming its app is — and declared with `options` beside the copy's own. `members` are
 * what its face writes by, each to its verb (16.117).
 */
export function remoteCopy(
    declare: Declarer,
    method: Method,
    methods: readonly Method[],
    address: string,
    streams: boolean,
    base: () => string,
    transport: Send,
    members: Readonly<Record<string, Method>>,
    options?: Record<string, unknown>,
): Record<string, unknown> {
    // 16.143 — the caller's trace goes with it, so the two apps' lines are one. Its own `traceparent`
    // is sent as it named it.
    const send: Send = (path, init) => {
        const { traceparent } = TRACE.headers()
        if (traceparent === undefined) return transport(path, init)
        const headers = new Headers(init?.headers)
        if (!headers.has('traceparent')) headers.set('traceparent', traceparent)
        return transport(path, { ...init, headers })
    }
    const route = new HandlerRoute(address)
    const sent = (
        args: Record<string, unknown> | undefined,
        signal: AbortSignal | undefined,
        verb: Method = method,
    ) => {
        // 16.115 — a relayed patch goes on as the JSON Patch it came as.
        const ops = verb === 'PATCH' ? args?.ops : undefined
        const request = Array.isArray(ops)
            ? patchRequest(
                  route,
                  (args?.given as Record<string, unknown>[] | undefined)?.[0],
                  ops as PatchOp[],
              )
            : rpcRequest(verb, route, args, 'no-store')
        const call = { method: verb, url: `${base()}${request.url}` }
        const answer = send(
            request.url,
            signal === undefined ? request.init : { ...request.init, signal },
        ).then(
            (response) =>
                answerFrom(response, undefined, streams && verb === method),
            (error: unknown) => {
                // An abort is the load's own ending (16.49); anything else reached no server, and
                // says where and why (16.141).
                if (signal?.aborted === true) throw error
                return noAnswer(
                    `${call.url} could not be reached: ${messageOf(error)}`,
                )
            },
        )
        return { call, answer }
    }
    const body = async (args: Record<string, unknown> | undefined) => {
        const { call, answer } = sent(args, startingLoadCall().signal)
        return answered(await answer, call)
    }
    // 16.32 — a streaming handler's chunks land as the answer's lines arrive; a refusal is thrown.
    const streamed = async function* (
        args: Record<string, unknown> | undefined,
    ): AsyncGenerator<unknown> {
        const { call, answer } = sent(args, startingLoadCall().signal)
        const settled = await answer
        if (settled.ok && settled.body !== undefined && settled.body !== null) {
            yield* answerChunks(settled.body, settled.framing)
            return
        }
        const value = orThrow(answered(settled, call))
        if (Array.isArray(value)) yield* value
    }
    const copy = declare(method, { streams })(
        streams ? streamed : body,
        method === 'GET' ? { ...options, ttl: 0 } : options,
    ) as Record<string, unknown>
    copy.address = address
    copy.methods = methods
    copy.url = (args?: Record<string, unknown>): string =>
        `${base()}${rpcRequest(method, route, args).url}`
    copy.raw = (
        args?: Record<string, unknown>,
        init?: RequestInit,
    ): Promise<Response> => {
        const asked = rpcRequest(method, route, args)
        return send(asked.url, rawInit(asked, init))
    }
    const faces: Partial<Record<Method, unknown>> = {}
    for (const member in members) {
        const verb = members[member] as Method
        if (verb === method || !methods.includes(verb)) continue
        // 16.137 — what a page's write through a stand-in is relayed by: the request it sent, and 46.23 —
        // the key it was sent under, which the app it reaches reads beside the entry.
        const face = declare(verb, { streams: false })(
            async (args: Record<string, unknown> | undefined) => {
                const key = sentKey(args)
                const { call, answer } = sent(
                    key === undefined ? args : { ...args, key },
                    startingLoadCall().signal,
                    verb,
                )
                return answered(await answer, call)
            },
            options,
        ) as Record<string, unknown>
        faces[verb] = face
        if (member === 'patch')
            (face as { [PATCHES]?: unknown })[PATCHES] = copy
        // 16.136 — no owner write.
        if (member === 'set' || member === 'patch') continue
        copy[member] = Object.assign(
            async (written?: unknown, given?: WriteOptions) => {
                const { call, answer } = sent(
                    writeArgs(written, given),
                    given?.signal,
                    verb,
                )
                return orThrow(answered(await answer, call))
            },
            { method: verb, address },
        )
    }
    ;(copy as { [FACES]?: unknown })[FACES] = faces
    return copy
}

// 16.18 — THE REQUEST A CALL IS, WRITTEN ONCE FOR BOTH ENDS. The browser's `wire` sends it, and the
// server writes the same request into a page's early-call script (41.20) — so the two have to agree
// to the byte, or the browser's call misses the request that was already started for it. `key` is
// that agreement: method, URL and body, which is what makes two requests the same one.
//
// A `GET` or `DELETE` carries its args in the URL, in `queryText`'s spelling (30.28), and a mutation
// in its body; 19.7 is where text becomes the declared type again. 16.9 — whatever the method, a
// parameter of the handler's route rides in the path, and the server puts it back among the args
// (16.65).

import { HandlerRoute } from './HandlerRoute.ts'
import { JSON_PATCH_TYPE } from './JSON_PATCH_TYPE.ts'
import { multipartArgs } from './multipartArgs.ts'
import { queryText } from './queryText.ts'
import type { PatchOp } from './reactive/patchLog.ts'
import type { Method } from './rpc.ts'

export type RpcRequest = {
    method: Method
    url: string
    /**
     * The JSON body of a mutation, the form one whose args hold a `Blob` is sent as (16.126), or
     * `undefined` where the args ride in the URL.
     */
    body: string | FormData | undefined
    /**
     * What `fetch` is handed: the method, the JSON content-type beside a JSON body — a form's is
     * the boundary `fetch` writes — and its `cache`.
     */
    init: RequestInit
    key: string
}

/**
 * 16.114 — the longest URL a `GET` is sent at: past it, the call is a `QUERY` carrying its args in its
 * body, which no proxy or server between the two ends refuses for its length.
 */
const LONGEST_URL = 2_048

/** 16.42 — `asked`'s init with `init` laid over it, a header `init` names replacing `asked`'s. */
export function rawInit(asked: RpcRequest, init?: RequestInit): RequestInit {
    // `Headers`, not a spread — the caller's may be a `Headers` itself, which spreads empty.
    const headers = new Headers(asked.init.headers)
    for (const [name, value] of new Headers(init?.headers))
        headers.set(name, value)
    return { ...asked.init, ...init, headers }
}

/**
 * Whether a method carries its args in the URL.
 *
 * The half of 16.18 both ends read.
 */
export function argsInURL(method: Method): boolean {
    return method === 'GET' || method === 'DELETE'
}

/**
 * The request a call is: its URL, body, `fetch` init and the `key` both ends match it by.
 *
 * `route` is the handler's, compiled where the caller holds one; an address is compiled here.
 * `idempotencyKey` is a queued mutation's (46.10), written as the header it is sent under every
 * time; it is not part of `key`, which names the call rather than one send of it.
 */
export function rpcRequest(
    method: Method,
    route: HandlerRoute | string,
    given: Record<string, unknown> | undefined,
    cache: RequestCache = 'no-cache',
    idempotencyKey?: string,
): RpcRequest {
    const { path, rest } = (
        typeof route === 'string' ? new HandlerRoute(route) : route
    ).split(given)
    let url = path
    let body: string | FormData | undefined
    // 16.114 — what the request is sent as: `QUERY` where a `GET`'s args outgrew its URL.
    let sent: Method | 'QUERY' = method
    if (argsInURL(method)) {
        const text = rest === undefined ? '' : queryText(rest)
        if (text !== '') url = `${url}?${text}`
        // 16.114 — a `GET` whose args outgrow its URL is the same read, its args in the body.
        if (method === 'GET' && url.length > LONGEST_URL) {
            url = path
            body = JSON.stringify(rest)
            sent = 'QUERY'
        }
    } else if (rest !== undefined)
        body = multipartArgs(rest) ?? JSON.stringify(rest)
    // 18.14 — A COPY IS ITS OWN CACHE and keeps its own `max-age`. What it asks the server once it
    // holds an answer is asked because it went stale, was invalidated or refreshed, and a cache
    // below it, which hears none of the three, would answer it with the value it was dropping — so
    // `no-cache`. A page's first load in a page the worker answers is the browser's to switch to
    // `force-cache` (16.80), where a kept copy is what opens the page without the network (45.18);
    // the outbox's send asks `no-store`. `rpc.raw` is handed `no-cache`, under whatever `init` its
    // caller passes. `no-cache` rather than `no-store`: a `fetch` the app writes itself to the same
    // address still reads 21.8's `max-age`.
    const init: RequestInit = { method: sent, cache }
    if (typeof body === 'string')
        init.headers = { 'content-type': 'application/json' }
    if (body !== undefined) init.body = body
    // 46.10 — a queued mutation is sent under one key every time, so a resend is answered once.
    if (idempotencyKey !== undefined)
        init.headers = { ...init.headers, 'idempotency-key': idempotencyKey }
    // A form's key is its args' JSON: what a call is, without reading what its files hold.
    const keyed = body instanceof FormData ? JSON.stringify(rest) : (body ?? '')
    return { method, url, body, init, key: `${method} ${url} ${keyed}` }
}

/**
 * The request a value's `patch` is: its JSON Patch, sent as one (RFC 5789, RFC 6902) to the address its
 * `GET` reads `args` at. 16.115, 16.116.
 */
export function patchRequest(
    route: HandlerRoute,
    args: Record<string, unknown> | undefined,
    ops: PatchOp[],
): RpcRequest {
    const { path, rest } = route.split(args)
    const text = rest === undefined ? '' : queryText(rest)
    const url = text === '' ? path : `${path}?${text}`
    const body = JSON.stringify(ops)
    return {
        method: 'PATCH',
        url,
        body,
        init: {
            method: 'PATCH',
            cache: 'no-store',
            headers: { 'content-type': JSON_PATCH_TYPE },
            body,
        },
        key: `PATCH ${url} ${body}`,
    }
}

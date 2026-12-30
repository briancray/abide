// 41.13, 41.20 — ONE PAGE'S RENDER, as the calls it makes see it. A page's render calls its handlers
// in process; each call is recorded once (1.8) — left in the seed buffer for the browser's own call
// to be answered from, and written into the document's head as the request the browser will make
// for it, so it starts before the bundle has arrived. The router begins one where it renders a page,
// a call made in it records into it through `RPC_SERVER.reached`, the document takes its early-call
// script, and the browser's call takes the seed back.
//
// ON THE SCOPE because that is the only thing a call made deep in a page's setup can find it through
// when requests interleave — `RPC_SERVER.reached` is one slot for every request in flight.

import { EARLY_CALLS } from '#shared/EARLY_CALLS.ts'
import type { HandlerRoute } from '#shared/HandlerRoute.ts'
import type { Cell } from '#shared/reactive/cellShape.ts'
import { isStreaming } from '#shared/reactive/producer.ts'
import { SCOPING } from '#shared/reactive/scoping.ts'
import type { Rpc } from '#shared/rpc.ts'
import { type RpcRequest, rpcRequest } from '#shared/rpcRequest.ts'
import { SCROLL_KEY } from '#shared/SCROLL_KEY.ts'

import { callerOf, callerOrMint } from './callerOf.ts'
import { CONTINUE_HEADER } from './CONTINUE_HEADER.ts'
import { markPainted } from './deferredBuilds.ts'
import { KEEP_HEADER } from './KEEP_HEADER.ts'
import { currentRequestScope, type RequestScope } from './requestScope.ts'
import {
    callsOnly,
    type Outcome,
    seedFor,
    type SeedSink,
    takeSeed,
} from './seedBuffer.ts'

/**
 * One call a page's render made: the request the browser will make for it, what it reached, and
 * whether the markup was built from it settled — `undefined` until the pass that built from it
 * ends (41.25, `markPainted`).
 */
export type PageCall = {
    request: RpcRequest
    reached: unknown
    painted: boolean | undefined
}

// SYNCHRONOUS SETUP IS WHAT MAKES ONE COUNTER ENOUGH. 34.3 keeps a setup from awaiting, so no other
// request's render runs between a component's two reads, however many renders are in flight.
let callsInRenders = 0

/**
 * How many calls renders have made, read on either side of a component's setup.
 *
 * 41.28 — what tells a child whose setup made a call, which is built after the turn as a page is.
 */
export function callsInRender(): number {
    return callsInRenders
}

// 41.29 — the seed sink of a render no page hydrates: every call is left to run when it is made.
const SEEDS_NOTHING: SeedSink = () => false

/** A page's render: the seed sink its calls report into, and the calls the browser will make. */
export class PageRender {
    readonly calls: PageCall[] = []
    private readonly seed: SeedSink

    constructor(seed: SeedSink) {
        this.seed = seed
    }

    /**
     * Records a call the render made: into the seed buffer (41.13), and — where the handler is
     * mounted — as the request the browser will make for it, for the early-call script (41.20). Once
     * per render, as the browser's `Rpc` makes it once, and the seed sink is what says which is the
     * once. `route` is the one the `Rpc` compiled for its address — `undefined` on a handler nothing
     * mounted (16.10).
     */
    record(
        rpc: object,
        args: unknown,
        reached: unknown,
        route: HandlerRoute | undefined,
    ): void {
        callsInRenders += 1
        if (!this.seed(rpc, args, reached)) return
        if (route === undefined) return
        this.calls.push({
            request: rpcRequest(
                (rpc as Rpc<unknown, unknown>).method,
                route,
                args as Record<string, unknown> | undefined,
            ),
            reached,
            painted: undefined,
        })
    }

    /**
     * The head markup that starts each of the page's calls before the bundle arrives, or `''` where
     * it made none — every call marked first as the markup just built read it (41.25).
     *
     * 41.20 — THE SCRIPT ITSELF: each call started with `fetch`, and its answer left under the call's
     * key in `EARLY_CALLS` for `wire` to take (41.21). An answer's body is left UNREAD (16.32), so a
     * streaming handler's copy takes its chunks as they land rather than after the last one.
     * Inline because nothing else runs before the bundle has arrived, which is the wait it exists
     * to overlap.
     *
     * 41.25 — A ROW ENDING IN `1` IS A CALL THE MARKUP WAS BUILT FROM SETTLED, a refusal included,
     * and its entry is marked `painted` for hydration to wait on — its body read to its bytes, so
     * the wait covers it too — a stream whose run had closed among them, whose copy then lands closed
     * (41.33). 41.26 — A STREAM STILL RUNNING IS NEVER MARKED: the browser reads its chunks as they
     * land — the first over http, the rest over the mux (16.97) — so no wait for its answer makes it
     * settled where the page hydrates, and its region is 41.24's to put right.
     *
     * 29.9, 29.10 — THE CALLS ARE DATA AND THE RUNNER IS A CONSTANT. What a page called differs per
     * response, so it rides in a JSON block a browser never executes, and the one script that does
     * run is the same bytes in every response — which is what lets `csp` permit it by its hash
     * rather than by the nonce an app's own inline script spends. The JSON has `<` escaped, so no
     * string in it can close the element.
     */
    earlyCallScript(): string {
        const calls = this.calls
        markPainted(calls)
        if (calls.length === 0) return ''
        const rows: (
            [string, string, RequestInit] | [string, string, RequestInit, 1]
        )[] = []
        for (const { request, painted, reached } of calls)
            rows.push(
                painted === true
                    ? [request.key, request.url, request.init, 1]
                    : // 16.97 — A STREAM IS STARTED HERE TO ITS FIRST CHUNK, and handed to the mux
                      // after it, rather than held open over http for as long as it streams.
                      isStreaming(reached)
                      ? [
                            request.key,
                            request.url,
                            {
                                ...request.init,
                                headers: { [CONTINUE_HEADER]: '1' },
                            },
                        ]
                      : [request.key, request.url, request.init],
            )
        return `<script type="application/json">${JSON.stringify(rows).replace(/</g, '\\u003c')}</script><script>${EARLY_CALL_RUNNER}</script>`
    }
}

/**
 * Begins the render of the page `request` asks for, in its scope, and returns it.
 *
 * 26.5 — the caller the seed buffer is keyed by is minted where the browser carries none: the same
 * one `principal.caller` reads for the rest of the request. 41.13 — every call the render makes is
 * left for the browser's own call to be answered from. 41.29 — BUT NOT A PAGE A SCRIPT FETCHED, which
 * nothing hydrates: its entries would answer the next call this caller makes with what the render
 * saw, a sign-in since included. The worker answers a navigation with the browser's own preload, or
 * the navigation itself (45.25), so the page that hydrates is never one a script fetched. 41.30 — SAVE ONE THE WORKER
 * KEEPS, whose early calls are what a later open of it starts.
 */
export function beginPageRender(request: Request): PageRender {
    const caller = callerOrMint()
    const keep = request.headers.get(KEEP_HEADER)
    const page = new PageRender(
        // A WORKER'S NAVIGATION IS STILL ONE: forwarded unchanged where a browser makes no preload
        // (45.25), it arrives `navigate` with its destination `empty`, and no script's fetch can ask
        // in that mode.
        request.headers.get('sec-fetch-dest') !== 'empty' ||
            request.headers.get('sec-fetch-mode') === 'navigate'
            ? seedFor(caller)
            : keep !== null
              ? callsOnly()
              : SEEDS_NOTHING,
    )
    const scope = currentRequestScope() as RequestScope
    scope.page = page
    scope.reread = rereading(page)
    return page
}

/** Renders on in this scope as no page's: an error page's render records nothing. 41.13. */
export function leavePageRender(): void {
    const scope = currentRequestScope() as RequestScope
    scope.page = undefined
    scope.reread = undefined
}

/** What `PageRender.record` takes, for a call made before there was a page to record it. */
type EarlierCall = Parameters<PageRender['record']>

// 41.37 — THE CALLS EACH VALUE'S LAST RUN MADE BEFORE A PAGE BEGAN, by the value's record. A body runs
// once a request (11.32), so a value a middleware read, as `authorize` reads `principal.resolved`,
// makes no call in the render after it, where the browser's own copy makes one. Held weakly: a
// request's values go with it, and a mux connection's scope outlives every call made in it.
const EARLIER = new WeakMap<Cell, { epoch: number; calls: EarlierCall[] }>()

/** Keeps `call` for the value whose run is making it; a call made in no run is no value's to make again. */
function keepEarlier(call: EarlierCall): void {
    const run = SCOPING.provider?.currentRun()
    if (run === undefined) return
    const held = EARLIER.get(run.cell)
    if (held?.epoch === run.epoch) held.calls.push(call)
    else EARLIER.set(run.cell, { epoch: run.epoch, calls: [call] })
}

/**
 * Records into `page` the earlier calls of each value it is told of, and of every value that one was
 * built from, each value looked at once.
 *
 * 41.37 — WHERE THE PAGE READS IT, and not as the page begins: a value only a middleware read is one
 * the browser never builds, and its call would be a request nothing takes.
 */
function rereading(page: PageRender): (cell: Cell) => void {
    const seen = new Set<Cell>()
    return function reread(cell) {
        if (seen.has(cell)) return
        seen.add(cell)
        const held = EARLIER.get(cell)
        if (held !== undefined)
            for (const call of held.calls) page.record(...call)
        for (const source of cell.sources) reread(source)
        if (cell.adoption !== null) reread(cell.adoption.source)
    }
}

/**
 * Records a call made in the page this scope is rendering, or keeps it for a page this request has
 * yet to begin.
 */
export function recordInRender(
    rpc: object,
    args: unknown,
    reached: unknown,
    route: HandlerRoute | undefined,
): void {
    const scope = currentRequestScope()
    if (scope === undefined) return
    if (scope.page !== undefined) scope.page.record(rpc, args, reached, route)
    else keepEarlier([rpc, args, reached, route])
}

/**
 * Takes what this request's caller's render reached for `rpc` and `args`, or `undefined`.
 *
 * 41.7 — the call a hydrating page makes for what its render already reached is answered from
 * that, and the handler is not run again (41.13).
 */
export function takeSeeded(
    rpc: object,
    args: unknown,
): Promise<Outcome> | undefined {
    const caller = callerOf()
    return caller === undefined ? undefined : takeSeed(caller, rpc, args)
}

// THE RUNNER RECORDS, IT NEVER CLASSIFIES: the `Response`, and a painted call's body read to its end
// — the one decision is `painted`, which the server made. `answerOf` reads the record as it reads an
// answer it fetched, so no second reading of a content type lives in a string no typecheck reaches.
// The shape is `EarlyCall`'s. 16.80 — a page the worker answers has it answer the page's calls too,
// which the browser alone can tell: the server cannot see whether a worker will replay this page.
export const EARLY_CALL_RUNNER = `(function(s,c,w){for(var i=0;i<c.length;i++)(function(k,u,n,h){if(w)n.cache='force-cache';var e=s[k]={painted:h,response:void 0,bytes:void 0};e.promise=fetch(u,n).then(function(r){return h?r.arrayBuffer().then(function(b){e.bytes=b;e.response=r}):e.response=r}).catch(function(){})})(c[i][0],c[i][1],c[i][2],c[i][3])})(self.${EARLY_CALLS}||(self.${EARLY_CALLS}={}),JSON.parse(document.currentScript.previousElementSibling.textContent),(self.navigator.serviceWorker||{}).controller)`

/** The early-call runner's hash, as `script-src` names it. 29.9. */
export const EARLY_CALL_HASH = `'sha256-${new Bun.CryptoHasher('sha256').update(EARLY_CALL_RUNNER).digest('base64')}'`

/**
 * 30.30 — THE SCROLL A RELOADED PAGE WAS LEFT AT, put back as its markup is parsed: written after the
 * page's region, so it runs once the content it scrolls into is in the document and before the
 * browser paints that content, rather than once the page hydrates — painted at the top, then a jump.
 * Read from `sessionStorage`, which a reload keeps in every browser, where a `replaceState` made as
 * the document leaves is not kept in all of them. Constant bytes, so `csp` permits it by its hash
 * (29.9).
 */
export const SCROLL_RUNNER = `(function(){try{var e=history.state,v=sessionStorage.getItem('${SCROLL_KEY}'+(e&&e.index)+':'+location.href);if(v){v=JSON.parse(v);scrollTo(v[0],v[1])}}catch(x){}})()`

/** 29.9 — the scroll runner's hash, permitted beside the early calls'. */
export const SCROLL_HASH = `'sha256-${new Bun.CryptoHasher('sha256').update(SCROLL_RUNNER).digest('base64')}'`

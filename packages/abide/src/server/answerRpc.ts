// 16.2 — A HANDLER, ANSWERED OVER HTTP. The call is `invokeHandler`'s, made in a request's own scope
// (11.32), and what this module adds is the transport either side of it: the args off the request,
// and the answer onto a response.
//
// WIRE-ONLY, per 16.13: `maxBodySize`, the `crossOrigin` preflight, and the text a URL or a form
// carried the args as.

import { ARGS_PART } from '#shared/ARGS_PART.ts'
import { PATCHES } from '#shared/FACES.ts'
import { type Failed, isFailed } from '#shared/Failed.ts'
import { essenceOf, framingOf } from '#shared/framing.ts'
import { isAsyncIterable } from '#shared/isAsyncIterable.ts'
import { isRecord } from '#shared/isRecord.ts'
import { JSON_PATCH_TYPE } from '#shared/JSON_PATCH_TYPE.ts'
import { mounted as underMount } from '#shared/mount.ts'
import { parsedJson } from '#shared/parsedJson.ts'
import { tokenName } from '#shared/pointerToken.ts'
import { POSITIONS } from '#shared/POSITIONS.ts'
import { putOwn } from '#shared/putOwn.ts'
import { collapsed } from '#shared/queryText.ts'
import { deadlineOf } from '#shared/reactive/producer.ts'
import { refuse } from '#shared/refuse.ts'
import type { Positions } from '#shared/rpc.ts'
import { RPC_SERVER } from '#shared/RPC_SERVER.ts'
import { argsInURL } from '#shared/rpcRequest.ts'
import { VERSION_HEADER } from '#shared/VERSION_HEADER.ts'
import { versionInEtag } from '#shared/versionInEtag.ts'

import {
    answered,
    answerFailure,
    type ErrorPages,
    handlerHeaders,
} from './answerFailure.ts'
import {
    answerPositioned,
    answerValue,
    namesEtag,
    sseHeaders,
} from './answerValue.ts'
import { argsFor } from './argsContract.ts'
import { callerCookieOf } from './callerOf.ts'
import { isOwnOrigin, positiveSetting } from './config.ts'
import { CONTINUE_HEADER } from './CONTINUE_HEADER.ts'
import { allows, crossingOrigin } from './crossingOrigin.ts'
import { handedOff } from './handedOff.ts'
import { failureOf } from './hooks.ts'
import { type Invocation, invokeHandler, originGate } from './invokeHandler.ts'
import type { Mounted } from './mountHandlers.ts'
import { OFFLINE_STALE } from './OFFLINE_STALE.ts'
import { overCeiling } from './overCeiling.ts'
import { prefers } from './prefers.ts'
import {
    changesWhoAsked,
    currentRequestScope,
    unreap,
    writtenStatus,
} from './requestScope.ts'
import type { Outcome } from './seedBuffer.ts'
import { spooledForm } from './spooledForm.ts'
import { UNCACHED } from './UNCACHED.ts'
import { versionOf } from './versionOf.ts'

/**
 * The `Response` to a call of `found` made over http, `params` being what its route matched.
 *
 * `found` answers the request's method — or, for an `OPTIONS`, the method its preflight asks
 * about: which handler a request reaches is the route table's to say (19.20).
 */
export async function answerRpc(
    found: Mounted,
    params: Record<string, string | string[]>,
    url: URL,
    request: Request,
    // 16.38 — what paints a refusal for a request that came as a navigation.
    pages: ErrorPages,
    // 21.22 — whether the device keeps what is answered.
    offline: boolean,
): Promise<Response> {
    const pathname = url.pathname
    const origin = request.headers.get('origin')
    // 16.24 — THE PREFLIGHT, answered by abide where the handler declared `crossOrigin`.
    if (request.method === 'OPTIONS')
        return origin !== null && allows(found.handler.crossOrigin, origin)
            ? preflight(found, origin, request)
            : answered(
                  refuse.notFound({ path: pathname, method: request.method }),
              )
    // 16.114 — a `QUERY` carries the `GET`'s args in its body.
    const inUrl = argsInURL(found.method) && request.method !== 'QUERY'
    const form = isForm(request)
    if (request.method === 'QUERY') {
        const refused = queryRefusal(request)
        if (refused !== undefined) return refused
    }
    // 21.19 — the origin the answer admits, where the handler declared it may read.
    const admitted = originGate(
        found.handler,
        crossingOrigin(origin, url),
        false,
    )
    if (isFailed(admitted)) return answered(admitted)
    const raw = await argsOf(
        request,
        url,
        inUrl,
        form,
        found.handler.maxBodySize,
        (found.handler as { [PATCHES]?: Mounted['handler'] | undefined })[
            PATCHES
        ],
        params,
    )
    if (isFailed(raw)) return answered(raw)
    // 16.50 — a `HEAD` is the `GET`'s answer, which the server sends without its body; 16.51 — and
    // it leaves the seed for the `GET` it stands in front of.
    const invoked = await invokeHandler(
        found,
        raw.args,
        raw.query,
        raw.placed ? {} : params,
        request.method !== 'HEAD',
    )
    if (isFailed(invoked)) return answered(invoked)
    const outcome = invoked.outcome
    // 16.38 — A MUTATION A DOCUMENT MADE — a form posted with no script — is answered as a navigation.
    if (
        !argsInURL(found.method) &&
        prefers(request, 'text/html', 'application/json')
    )
        return navigated(outcome, request, pathname, pages)
    const answer = await answerOutcome(invoked, request, found, offline)
    // A `Response` the handler built is its own — but the origin answer below is laid over it, so it
    // varies on `Origin` too (21.7), which `handlerHeaders` never reached.
    if (outcome.settled && outcome.value instanceof Response)
        answer.headers.append('vary', 'origin')
    else invoked.timed()
    // 16.97 — AN EARLY CALL OF A STREAM goes over http to its first chunk, and over the mux after it.
    return admitting(
        // 16.97 — and only where the rest can be filed under who asked, as it was when it asked: a
        // request with a caller, whose answer writes no cookie and signs no one in or out.
        request.headers.has(CONTINUE_HEADER) &&
            answer.status === 200 &&
            answer.body !== null &&
            framingOf(answer.headers.get('content-type')) === 'jsonl' &&
            callerCookieOf(request) !== undefined &&
            !changesWhoAsked(answer.headers)
            ? handedOff(answer, request)
            : answer,
        admitted,
    )
}

/** The answer with the crossing origin allowed, where the handler admits it. 21.19. */
function admitting(answer: Response, admitted: string | null): Response {
    if (admitted !== null)
        answer.headers.set('access-control-allow-origin', admitted)
    return answer
}

async function answerOutcome(
    invoked: Invocation,
    request: Request,
    found: Mounted,
    offline: boolean,
): Promise<Response> {
    const { outcome, entry } = invoked
    if (!outcome.settled) return answered(failureOf(outcome.error))
    const value = outcome.value
    // The `global` value the answer came from, or `undefined` for one built per request. 18.22 — or
    // for one whose production has moved past what is answered: a seeded answer is what the render
    // reached (41.13). 18.23 — or for a binary.
    const serving =
        entry !== undefined &&
        !(
            value instanceof Blob ||
            value instanceof ArrayBuffer ||
            ArrayBuffer.isView(value)
        ) &&
        (isAsyncIterable(value) ||
            (entry as { peek(): unknown }).peek() === value)
            ? entry
            : undefined
    // 21.3 — what the handler wrote through `response` is laid over it at the exit (21.10).
    const headers = handlerHeaders()
    // When the production answered stops being servable, or Infinity where nothing bounds it.
    const deadline =
        serving === undefined ? Number.POSITIVE_INFINITY : deadlineOf(serving)
    // 18.5 — the version a follower resumes from (18.6), as the answer's `ETag`: guarded or not,
    // since a guarded `GET` is fed once its rungs admit the follower (18.8), and this answer passed
    // them already.
    const etag = serving !== undefined ? `"${versionOf(serving)}"` : undefined
    if (etag !== undefined) {
        headers.set(VERSION_HEADER, etag)
        for (const followers of RPC_SERVER.following)
            followers.served(found.handler, serving, invoked.key as string)
    }
    // 21.22 — A `GET` THE DEVICE KEEPS, where the worker is there to keep it: a value, not a
    // refusal (16.40) nor a stream with no end to keep (16.32) — a generator's, or the lines a
    // `response.jsonl` or a `response.sse` fixed.
    const framing = currentRequestScope()?.framing
    const kept =
        offline &&
        found.method === 'GET' &&
        !isFailed(value) &&
        !isAsyncIterable(value) &&
        framing !== 'jsonl' &&
        framing !== 'sse' &&
        writtenStatus() < 300
    // 21.8, 21.9, 21.11 — WHAT IS LEFT OF THE LIFE OF THE PRODUCTION ANSWERED, in place of
    // `no-store` or ahead of 21.22's directives, and nothing else. 21.17 — a `ttl` of Infinity is
    // bounded by `invalidate` alone (11.35), which no cache downstream hears, so it keeps the default.
    const life = Number.isFinite(deadline)
        ? `, max-age=${Math.max(0, Math.floor((deadline - Date.now()) / 1000))}`
        : ''
    if (life !== '' || kept)
        headers.set(
            'cache-control',
            `private${life}${kept ? `, ${OFFLINE_STALE}` : ''}`,
        )
    // 18.19 — A READER HOLDING THIS VERSION IS TOLD SO, and sent no body.
    if (
        etag !== undefined &&
        namesEtag(request.headers.get('if-none-match'), etag)
    )
        return new Response(null, { status: 304, headers })
    // 18.20 — A READER ASKING FOR AN EVENT STREAM IS FOLLOWED, rather than answered once: the value,
    // then each change, from the version its `Last-Event-ID` names. A handler that streams answers
    // its own chunks as it always has (16.45).
    const followers = currentRequestScope()?.app?.followers
    if (
        etag !== undefined &&
        followers !== undefined &&
        !isAsyncIterable(outcome.value) &&
        prefers(request, 'text/event-stream', 'application/json')
    ) {
        const events = handlerHeaders()
        sseHeaders(events)
        return new Response(
            followers.events(
                found,
                invoked.args,
                versionInEtag(request.headers.get('last-event-id')),
            ),
            { status: 200, headers: events },
        )
    }
    // 16.40 FOR A STREAM TOO. A stream's head waits on its first chunk, so one refusing before it
    // said anything throws out of the answer rather than settling into the outcome — and was answered
    // 500, as a throw that is not a `Failed` is (16.41), where the refusal named its own status. Any
    // other throw goes on to where it went before.
    try {
        const positions = (
            found.handler as { [POSITIONS]?: Positions | undefined }
        )[POSITIONS]
        if (positions !== undefined && isAsyncIterable(value))
            return await answerPositioned(
                value,
                positions,
                request,
                headers,
                writtenStatus(),
            )
        return await answerValue(
            outcome.value,
            request,
            headers,
            writtenStatus(),
        )
    } catch (error) {
        if (isFailed(error)) return answered(error)
        throw error
    }
}

/**
 * The args a request carries, and the query its text was read from where it was text (19.7): a URL's
 * search, `''` for a form's fields, and `undefined` for JSON, which is typed already.
 */
async function argsOf(
    request: Request,
    url: URL,
    inUrl: boolean,
    form: boolean,
    maxBodySize: number | undefined,
    // 16.115 — what a JSON Patch sent here patches, where it is a value's.
    patches: Mounted['handler'] | undefined,
    params: Record<string, string | string[]>,
): Promise<
    | { args: unknown; query: string | undefined; placed?: boolean | undefined }
    | Failed<string, unknown>
> {
    if (inUrl) {
        const query = url.searchParams
        return {
            args: query.size === 0 ? undefined : collapsed(query),
            query: url.search,
        }
    }
    const ceiling = ceilingFor(request, maxBodySize)
    if (isFailed(ceiling)) return ceiling
    // 16.129 — A MULTIPART BODY IS READ AS IT ARRIVES, its files written to disk rather than held.
    const boundary = boundaryOf(request)
    if (boundary !== undefined) {
        const parts = await spooledForm(request, boundary, ceiling)
        if (isFailed(parts)) return parts
        unreap(currentRequestScope())
        // 16.127 — a call's args, each file laid in where its part's pointer names.
        const sent = parts.get(ARGS_PART)
        if (typeof sent === 'string') return argsOfParts(sent, parts)
        // 16.38, 16.128 — a form's fields, its files `File`s, a field given more than once a list.
        return { args: collapsed(parts), query: '' }
    }
    const body = await bodyUnder(request, ceiling)
    if (isFailed(body)) return body
    unreap(currentRequestScope())
    // 16.38 — a form's fields, a field given more than once a list, as a query's are.
    if (form) {
        // Caught where it would not parse, as JSON is below: a body nobody could read is the caller's.
        const fields = await body.formData().catch(() => undefined)
        return fields === undefined
            ? refuse(400, 'The request body is not a form.')
            : { args: collapsed(fields), query: '' }
    }
    if (essenceOf(request.headers.get('content-type')) !== JSON_PATCH_TYPE)
        return argsOfJson(await body.text())
    // 16.146
    if (patches === undefined)
        return refuse(415, 'This address takes no JSON Patch.')
    const ops = parsedJson(await body.text())
    if (!Array.isArray(ops))
        return refuse(400, 'The request body is not a JSON Patch.')
    // The value patched is the one a `GET` of this URL reads, so its args are read as that `GET`'s are.
    try {
        const args = argsFor(
            patches,
            url.searchParams.size === 0
                ? undefined
                : collapsed(url.searchParams),
            url.search,
            params,
        )
        return {
            args: { given: args === undefined ? [] : [args], ops },
            query: undefined,
            placed: true,
        }
    } catch (refused) {
        if (isFailed(refused)) return refused
        throw refused
    }
}

/** What a JSON body's args were read as: typed already, so no query to coerce them from. */
type JsonArgs = { args: unknown; query: undefined }

/** 16.20 — a JSON body's args, or the refusal of one that is not an `Args`. */
function argsOfJson(text: string): JsonArgs | Failed<'HttpError', undefined> {
    if (text === '') return { args: undefined, query: undefined }
    const parsed = parsedJson(text)
    if (parsed === undefined)
        return refuse(400, 'The request body is not JSON.')
    if (!isRecord(parsed))
        return refuse(400, 'The request body is not an object of args.')
    return { args: parsed, query: undefined }
}

/**
 * 16.127 — the `args` part's JSON with every other part laid in as a `File` at the JSON Pointer it is
 * named by: a place the JSON holds `null` at, which 16.126 writes where each file stood. One naming
 * anything else is refused, so a part cannot write over a member the args gave.
 */
function argsOfParts(
    sent: string,
    parts: FormData,
): JsonArgs | Failed<'HttpError', undefined> {
    const read = argsOfJson(sent)
    if (isFailed(read)) return read
    const args = read.args
    for (const [name, value] of parts) {
        if (name === ARGS_PART) continue
        const container = placeOf(args, name)
        const last = lastToken(name)
        if (
            typeof value === 'string' ||
            container === undefined ||
            !Object.hasOwn(container, last) ||
            (container as Record<string, unknown>)[last] !== null
        )
            return refuse(
                400,
                `The request part '${name}' names no place the args hold a file at.`,
            )
        putOwn(container as Record<string, unknown>, last, value)
    }
    return read
}

/** The record or list a JSON Pointer's last token is a member of, or `undefined` where none is. */
function placeOf(args: unknown, pointer: string): object | undefined {
    if (!pointer.startsWith('/')) return undefined
    const tokens = pointer.slice(1).split('/')
    let at: unknown = args
    for (let index = 0; index < tokens.length - 1; index += 1) {
        if (at === null || typeof at !== 'object') return undefined
        const token = tokenName(tokens[index] as string)
        if (!Object.hasOwn(at, token)) return undefined
        at = (at as Record<string, unknown>)[token]
    }
    return at !== null && typeof at === 'object' ? at : undefined
}

function lastToken(pointer: string): string {
    return tokenName(pointer.slice(pointer.lastIndexOf('/') + 1))
}

/**
 * The ceiling `maxBodySize` sets on a request's body, or `ABIDE_MAX_REQUEST_BODY_SIZE` where it is
 * unset, or a 413 refusal where the length the request declared is already past it.
 *
 * 16.54 — NO CEILING BY DEFAULT. 16.55 — read off the declared length before a byte of the body is.
 */
function ceilingFor(
    request: Request,
    maxBodySize: number | undefined,
): number | Failed<'HttpError', undefined> {
    const ceiling =
        maxBodySize ??
        positiveSetting('ABIDE_MAX_REQUEST_BODY_SIZE', Number.POSITIVE_INFINITY)
    return Number(request.headers.get('content-length') ?? 0) > ceiling
        ? overCeiling(ceiling)
        : ceiling
}

/**
 * The request's body, received whole, under the ceiling `ceilingFor` reads, or a 413 refusal past it.
 *
 * 16.78 — EVERY BODY ABIDE READS, a handler's and `/__abide/mcp`'s and `/__abide/bridge`'s alike.
 * 16.23 — and the request received whole once it is read, which is where its idle timeout goes off.
 */
export async function bodyWithin(
    request: Request,
    maxBodySize: number | undefined,
): Promise<Response | Failed<'HttpError', undefined>> {
    const ceiling = ceilingFor(request, maxBodySize)
    if (isFailed(ceiling)) return ceiling
    const body = await bodyUnder(request, ceiling)
    if (!isFailed(body)) unreap(currentRequestScope())
    return body
}

/**
 * The request's body read up to `ceiling`, as a `Response`, or a 413 refusal past it.
 *
 * 16.55 — A BODY WITH NO DECLARED LENGTH, BOUNDED AS IT STREAMS: counted chunk by chunk and cut
 * off at the chunk that passes the ceiling, so a caller that never said how much it would send is
 * never held past it. What it read is handed back as a `Response` for the parse to read as it
 * would the request.
 */
async function bodyUnder(
    request: Request,
    ceiling: number,
): Promise<Response | Failed<'HttpError', undefined>> {
    if (!Number.isFinite(ceiling))
        // A blob, which a `Response` shares where it copies an `ArrayBuffer`.
        return new Response(await request.blob(), {
            headers: request.headers,
        })
    const chunks: Uint8Array[] = []
    let size = 0
    if (request.body !== null)
        for await (const chunk of request.body) {
            size += chunk.byteLength
            // Leaving the loop cancels the stream, so the rest is never read.
            if (size > ceiling) return overCeiling(ceiling)
            chunks.push(chunk)
        }
    return new Response(Bun.concatArrayBuffers(chunks), {
        headers: request.headers,
    })
}

/**
 * 16.145 — what a `QUERY` whose body is not JSON is refused with, or `undefined`: RFC 10008 2 has a
 * server fail one that does not say what its body is, rather than guess, and 3 says what it takes.
 */
function queryRefusal(request: Request): Response | undefined {
    const type = request.headers.get('content-type')
    if (type !== null && essenceOf(type) === 'application/json')
        return undefined
    const answer = answered(
        type === null
            ? refuse(400, 'A QUERY names its body in content-type.')
            : refuse(415, 'A QUERY carries its args as application/json.'),
    )
    answer.headers.set('accept-query', 'application/json')
    return answer
}

function preflight(found: Mounted, origin: string, request: Request): Response {
    const headers = new Headers({
        'access-control-allow-origin': origin,
        // 16.114 — a `GET` whose args outgrow its URL is sent as a `QUERY`, which is preflighted.
        'access-control-allow-methods':
            found.method === 'GET' ? 'GET, QUERY' : found.method,
        'access-control-max-age': '600',
        vary: 'origin',
    })
    const asked = request.headers.get('access-control-request-headers')
    if (asked !== null) headers.set('access-control-allow-headers', asked)
    return new Response(null, { status: 204, headers })
}

/** The boundary of a `multipart/form-data` body, or `undefined` where the body is not one. */
function boundaryOf(request: Request): string | undefined {
    const type = request.headers.get('content-type')
    if (essenceOf(type) !== 'multipart/form-data') return undefined
    const found = /;\s*boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(type as string)
    return found === null ? undefined : (found[1] ?? found[2])
}

function isForm(request: Request): boolean {
    const type = essenceOf(request.headers.get('content-type'))
    return (
        type === 'application/x-www-form-urlencoded' ||
        type === 'multipart/form-data'
    )
}

/**
 * The answer a form posted with no script gets.
 *
 * 16.38 — a `response.redirect` the handler wrote passes through; a value is a 303 back where the form was;
 * a refusal renders the nearest error page at its own status, and a fault renders it at 500.
 */
async function navigated(
    outcome: Outcome,
    request: Request,
    pathname: string,
    pages: ErrorPages,
): Promise<Response> {
    if (!outcome.settled)
        return answerFailure(pages, pathname, failureOf(outcome.error), request)
    if (isFailed(outcome.value))
        return answerFailure(pages, pathname, outcome.value, request)
    const headers = new Headers({ 'cache-control': UNCACHED })
    const written = currentRequestScope()?.response
    const status = written?.status ?? 200
    if (
        status >= 300 &&
        status < 400 &&
        written?.headers.has('location') === true
    )
        return new Response(null, { status, headers })
    // 16.53 — back where the form was only where that is this app: a `Referer` naming another
    // origin makes the 303 an open redirect.
    const referer = request.headers.get('referer')
    const from = referer === null ? null : URL.parse(referer)
    headers.set(
        'location',
        from !== null && isOwnOrigin(from.origin, request.url)
            ? from.href
            : underMount('/'),
    )
    return new Response(null, { status: 303, headers })
}

// 41.21 — A CALL THE PAGE ALREADY STARTED IS TAKEN, NOT MADE AGAIN, and what a call answered is read
// one way whoever made it: a handler's `wire`, and a handler abide mounts itself (`seededDocument`).
//
// ONE CLASSIFIER. The early-call script (41.20) records the `Response` and nothing it decides, so
// an answer the page started and one fetched here are read by `answerFrom` alike.

import {
    failedFrom,
    holdUntil,
    isProblem,
    retryAtOf,
    tracedBy,
} from './Failed.ts'
import {
    carriesBytes,
    type Framed,
    framedChunks,
    framingOf,
} from './framing.ts'
import { hydrated } from './hydrating.ts'
import { KEPT_HEADER } from './KEPT_HEADER.ts'
import { LOG_HEADER } from './LOG_HEADER.ts'
import { refused, type RefusedCall } from './onRefusal.ts'
import { parsedJson } from './parsedJson.ts'
import { principalRotated } from './principalRotated.ts'
import { answeredAtOnce } from './reactive/producer.ts'
import { refuse } from './refuse.ts'
import type { RpcRequest } from './rpcRequest.ts'
import { takeEarlyCall } from './takeEarlyCall.ts'
import { VERSION_HEADER } from './VERSION_HEADER.ts'
import { versionInEtag } from './versionInEtag.ts'

/** What a call answered, classified once. */
export type Answer = {
    status: number
    statusText: string
    /** A 2xx. */
    ok: boolean
    /** What precedes each chunk's JSON on its line (16.32), or `null` where the answer is not framed. */
    framing: Framed | null
    /**
     * Whether a subscriber may follow it (18.24): a 2xx that is not a binary, whose bytes the mux's
     * JSON frames cannot carry.
     */
    followable: boolean
    /** The version its `ETag` named (18.5). */
    version: number | undefined
    /** 18.50 — the log the numbered entries it streams are of, or `undefined` where it streams none. */
    log: string | undefined
    /** The `max-age` its `cache-control` named, in ms (18.14, 21.8). */
    life: number | undefined
    /** 16.85 — whether the worker answered from a copy it kept rather than the network (45.22). */
    kept: boolean
    text: string | undefined
    /**
     * A binary answer's body read to the end (16.34), set in place of `text` — a body read as text
     * is not the bytes it carried.
     */
    bytes: Uint8Array | undefined
    /**
     * A streamed answer's body, left unread so its chunks are taken as they land (16.32): framed,
     * or a binary's where `framing` is `null`.
     */
    body: ReadableStream<Uint8Array> | null | undefined
    /** The trace id its `traceresponse` named (21.2), handed to `onRefusal` with a refusal (37.24). */
    trace: string | undefined
    /** 15.23 — the time a failure's `Retry-After` named, in epoch ms. */
    retryAt: number | undefined
}

/**
 * A call's answer: the early call's where the page started one, fetched where it did not.
 *
 * 41.27 — SETTLED AT ONCE ONLY WHERE THE SERVER PAINTED IT SETTLED. One it painted in flight is in
 * flight while the page adopts, however early its answer landed, so the arm adopted is the arm
 * painted and the answer then swaps it as any answer does.
 *
 * 16.32 — a `streams` caller is handed a framed answer's body unread; any other has it read to the
 * end.
 */
export function answerOf(
    request: RpcRequest,
    streams: boolean,
    signal: AbortSignal | undefined,
    onprogress?: (sent: number, total: number) => void,
): Answer | Promise<Answer> {
    const early = takeEarlyCall(request.key)
    if (early === undefined)
        return fetched(request, streams, signal, onprogress)
    if (early.painted === 1 && early.response !== undefined) {
        answeredAtOnce()
        return answerFrom(early.response, early.bytes, streams)
    }
    // 41.25 — ONE PAINTED SETTLED IS ANSWERED AS IT LANDS, whoever took it: hydration waits for it
    // (`paintedCallsLanded`), so setup reads it settled, as the markup was built from it. Held
    // behind 41.27's wait too, a value a module built at import was in flight at adopt.
    //
    // 41.27 — ONE PAINTED IN FLIGHT IS HELD UNTIL THE PAGE HAS HYDRATED, however early the call was
    // made: a value built at a module's import calls before the page is set up, and its answer
    // landing while the page loads had the page adopt an arm the server never painted.
    const landed =
        early.painted === 1 ? early.promise : early.promise.then(hydrated)
    return landed.then(() =>
        // An early call whose request failed is made again.
        early.response === undefined
            ? fetched(request, streams, signal)
            : answerFrom(early.response, early.bytes, streams),
    )
}

/** Fetches a call's answer. */
async function fetched(
    request: RpcRequest,
    streams: boolean,
    signal: AbortSignal | undefined,
    onprogress?: (sent: number, total: number) => void,
): Promise<Answer> {
    let response: Response
    try {
        response =
            // 16.132 — a call with a file in it is always sent where its upload can be heard.
            request.body instanceof FormData ||
            (onprogress !== undefined && request.body !== undefined)
                ? await sentWithProgress(request, signal, onprogress)
                : await fetch(
                      request.url,
                      signal === undefined
                          ? request.init
                          : { ...request.init, signal },
                  )
    } catch (error) {
        // An abort is the load's own ending (16.49), which the value has already answered.
        if (signal?.aborted === true) throw error
        // 16.79 — NO ANSWER AT ALL, as a status the app can narrow on rather than the browser's
        // own `TypeError`, whose message differs in each.
        return noAnswer()
    }
    // THE HANDLER SIGNED THIS CALLER IN OR OUT, and the cookie is already the browser's.
    principalRotated(response, request.method)
    return answerFrom(response, undefined, streams)
}

/**
 * 16.132 — A CALL WHOSE BODY IS HEARD AS IT GOES is sent by `XMLHttpRequest`, the one sender a
 * browser reports an upload's progress from: every call whose args hold a file, and every call
 * handed `onprogress`.
 *
 * 16.32 — ITS ANSWER STILL STREAMS. The `Response` is handed over once the answer's headers arrive,
 * its body a stream fed as the answer lands, so `answerFrom` reads the framing they name exactly as it
 * reads `fetch`'s. The body is read as `x-user-defined` text, whose every character is one byte of
 * the answer, so a binary answer streams too. Rejected as `fetch` rejects: a `TypeError` where nothing
 * answered, the signal's reason where it aborted.
 */
function sentWithProgress(
    request: RpcRequest,
    signal: AbortSignal | undefined,
    onprogress: ((sent: number, total: number) => void) | undefined,
): Promise<Response> {
    return new Promise((resolve, reject) => {
        const sending = new XMLHttpRequest()
        sending.open(request.init.method ?? 'POST', request.url)
        sending.overrideMimeType('text/plain; charset=x-user-defined')
        for (const [name, value] of new Headers(request.init.headers))
            sending.setRequestHeader(name, value)
        if (onprogress !== undefined)
            sending.upload.onprogress = (event) =>
                onprogress(event.loaded, event.total)
        let answering: ReadableStreamDefaultController<Uint8Array> | undefined
        let read = 0
        // What landed since the last read, as the bytes it is.
        const pump = (): void => {
            const text = sending.responseText
            if (answering === undefined || text.length === read) return
            const bytes = new Uint8Array(text.length - read)
            // A byte past 127 is a private-use character whose low byte it is, and a `Uint8Array`
            // keeps the low byte of what it is handed.
            for (let at = 0; at < bytes.length; at += 1)
                bytes[at] = text.charCodeAt(read + at)
            read = text.length
            answering.enqueue(bytes)
        }
        sending.onreadystatechange = () => {
            if (sending.readyState !== XMLHttpRequest.HEADERS_RECEIVED) return
            const empty = NULL_BODY_STATUSES.has(sending.status)
            resolve(
                new Response(
                    empty
                        ? null
                        : new ReadableStream<Uint8Array>({
                              start(controller) {
                                  answering = controller
                              },
                              cancel() {
                                  sending.abort()
                              },
                          }),
                    {
                        status: sending.status,
                        statusText: sending.statusText,
                        headers: headersOf(sending.getAllResponseHeaders()),
                    },
                ),
            )
        }
        sending.onprogress = pump
        sending.onload = () => {
            pump()
            answering?.close()
        }
        // Before the headers, the call is refused as `fetch` refuses one; after, its body errors.
        sending.onerror = () => {
            const failed = new TypeError('Failed to fetch')
            reject(failed)
            answering?.error(failed)
        }
        sending.onabort = () => {
            reject(signal?.reason)
            answering?.error(signal?.reason)
        }
        signal?.addEventListener('abort', () => sending.abort(), {
            once: true,
        })
        sending.send(request.body as XMLHttpRequestBodyInit)
    })
}

/** The statuses a `Response` is built with no body for, or its constructor throws. */
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304])

/** `getAllResponseHeaders()`'s CRLF-separated `name: value` lines, as `Headers`. */
function headersOf(lines: string): Headers {
    const headers = new Headers()
    for (const line of lines.split('\r\n')) {
        const colon = line.indexOf(':')
        if (colon > 0)
            headers.append(line.slice(0, colon), line.slice(colon + 1).trim())
    }
    return headers
}

/**
 * The answer a call that reached no server stands in for: a 503, which `answered` refuses with `why`
 * as its message where one is given (16.141), else its status's text.
 */
export function noAnswer(why = ''): Answer {
    return {
        status: 503,
        statusText: why,
        ok: false,
        framing: null,
        followable: false,
        version: undefined,
        log: undefined,
        life: undefined,
        kept: false,
        text: '',
        bytes: undefined,
        body: undefined,
        trace: undefined,
        retryAt: undefined,
    }
}

/** 46.4 — no answer at all (16.79), or a gateway's: try again later. */
export function unanswered(answer: Answer): boolean {
    return (
        answer.status === 502 || answer.status === 503 || answer.status === 504
    )
}

/**
 * `response`, classified: a body `read` to its end already (an early call the server painted)
 * decoded as what it carried, and one unread read as bytes where it is a binary (16.34), as text
 * otherwise — or left unread for a `streams` caller where it is framed or a binary (16.32, 16.46).
 */
export function answerFrom(
    response: Response,
    read: ArrayBuffer | undefined,
    streams: boolean,
): Answer | Promise<Answer> {
    const { status, statusText, headers } = response
    const type = headers.get('content-type')
    const ok = status >= 200 && status < 300
    const framing = framingOf(type)
    const binary = ok && carriesBytes(type)
    const seconds = /max-age=(\d+)/.exec(headers.get('cache-control') ?? '')
    const answer: Answer = {
        status,
        statusText,
        ok,
        framing,
        followable: ok && !binary,
        version: versionInEtag(headers.get(VERSION_HEADER)),
        log: headers.get(LOG_HEADER) ?? undefined,
        life: seconds === null ? undefined : Number(seconds[1]) * 1000,
        kept: headers.has(KEPT_HEADER),
        text: undefined,
        bytes: undefined,
        body: undefined,
        trace: headers.get('traceresponse')?.split('-')[1],
        retryAt: ok ? undefined : retryAtOf(headers.get('retry-after')),
    }
    if (read !== undefined) {
        if (binary) answer.bytes = new Uint8Array(read)
        else answer.text = new TextDecoder().decode(read)
        return answer
    }
    if (streams && ok && (binary || framing !== null)) {
        answer.body = response.body
        return answer
    }
    return binary
        ? response.arrayBuffer().then((buffer) => {
              answer.bytes = new Uint8Array(buffer)
              return answer
          })
        : response.text().then((text) => {
              answer.text = text
              return answer
          })
}

/**
 * What a call of `request` answers as a value — `answered` over `answerOf` — settled at once where the
 * page already holds its answer (41.25), and a promise of it otherwise.
 */
export function answeredValue(request: RpcRequest): unknown {
    const answer = answerOf(request, false, undefined)
    return answer instanceof Promise
        ? answer.then((settled) => answered(settled, request))
        : answered(answer, request)
}

/**
 * What a call's body hands back: the value, nothing (16.31), or the refusal it was answered with.
 *
 * The refusal (15.1) is rebuilt as the `Failed` the server returned. RETURNED, so the value refuses
 * (15.5) rather than failing the way a network error does — and handed to `onRefusal` (37.24) on
 * its way, `call` being the request it answers.
 *
 * 16.32 — A FRAMED STREAM IS COLLECTED INTO THE CHUNKS IT CARRIED, which is the value a streaming
 * handler holds once its run has closed — for a copy the build did not mark as streaming, whose
 * value is one production. A marked one reads its body as it lands (`framedStream`).
 */
export function answered(
    answer: Answer,
    call: Omit<RefusedCall, 'trace'>,
): unknown {
    if (answer.status === 204) return undefined
    if (answer.ok) {
        // 16.34 — a binary decodes back to the bytes it was.
        if (answer.bytes !== undefined) return answer.bytes
        if (answer.framing !== null)
            return framedChunks(answer.text ?? '', answer.framing)
    }
    const body = parsedJson(answer.text ?? '')
    if (answer.ok) return body
    const refusal = isProblem(body)
        ? failedFrom(body)
        : refuse(answer.status, answer.statusText || undefined)
    // 15.23 — the wait the answer named stays with the refusal it rebuilt.
    if (answer.retryAt !== undefined) holdUntil(refusal, answer.retryAt)
    // 48.1 — and the trace it named, so a report of the refusal holds it.
    if (answer.trace !== undefined) tracedBy(refusal, answer.trace)
    refused(refusal, {
        method: call.method,
        url: call.url,
        trace: answer.trace,
    })
    return refusal
}

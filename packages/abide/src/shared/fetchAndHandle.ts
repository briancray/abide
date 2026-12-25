// `fetch`, ASKED ONCE, ITS BODY READ AS ITS TYPE SAYS: 54.7-54.10, 54.23-54.27. Isomorphic, as
// `fetch` is: on a server a call carries the server's credentials, in a browser the page's.
// NO POLICY OF ITS OWN: an answer held for a while is a `memo` over the call (11.45), and the
// retries, their spacing and a deadline are a `pipe`'s (57.9-57.12), whose signal it ends on as it
// ends on any owner's (54.8).

import { isFailed, isFailedNamed } from './Failed.ts'
import { type FetchFailed, fetchFailed } from './fetchFailed.ts'
import { readBody, refusedBy } from './handle.ts'
import { namedLogger, TRACE } from './log.ts'
import { abortSignal } from './reactive/abortSignal.ts'
import { runSchema, type Schema } from './Schema.ts'

const FETCH_NAMESPACE = 'abide:fetch'

// What a page's own path is read under, where no span is written.
const NO_ORIGIN = 'http://page'

const FETCH_LOG = namedLogger(FETCH_NAMESPACE)

/** `fetch`'s own options, and the reading and the gate beside them. */
export type FetchOptions<T> = RequestInit & {
    /**
     * 54.10 — the body read as JSON, text or a `Blob` whatever its type says, in place of as `handle`
     * reads it, or the `Response` itself, its body unread, where what is wanted is a header.
     */
    as?: 'json' | 'text' | 'blob' | 'response' | undefined
    /** 54.10 — what the body must be, checked before it is the answer. */
    schema?: Schema<T> | undefined
}

/** A body as text, checked against `schema` where one is given: 54.7-54.10. */
function fetchBody<T = string>(
    url: string | URL,
    options: FetchOptions<T> & { as: 'text' },
): Promise<T>
/** The 2xx `Response` itself, its body unread, checked against `schema` where one is given: 54.7-54.10. */
function fetchBody<T = Response>(
    url: string | URL,
    options: FetchOptions<T> & { as: 'response' },
): Promise<T>
/** A body as a `Blob`, checked against `schema` where one is given: 54.7-54.10. */
function fetchBody<T = Blob>(
    url: string | URL,
    options: FetchOptions<T> & { as: 'blob' },
): Promise<T>
/**
 * A body read as its `content-type` says, as `handle` reads one, or as JSON where `as` says so,
 * checked against `schema` where one is given: 54.7-54.10.
 */
function fetchBody<T = unknown>(
    url: string | URL,
    options?: FetchOptions<T>,
): Promise<T>
async function fetchBody<T>(
    url: string | URL,
    options: FetchOptions<T> = {},
): Promise<T> {
    // 54.9 — a refusal rejects, as a handler's call does (16.3): `await` hands back the body alone.
    const answered = await answeredFor(url, options)
    if (isFailed(answered)) throw answered
    return answered
}

/**
 * Another service's answer, rejected with the `FetchFailed` it was refused with (54.9), and
 * `fetchAndHandle.isError` to narrow a caught failure to one, as `rpc.isError` narrows a handler's (54.37).
 */
export const fetchAndHandle: typeof fetchBody & {
    isError<Name extends 'FetchFailed'>(
        error: unknown,
        name: Name,
    ): error is FetchFailed
} = Object.assign(fetchBody, {
    isError: (error: unknown, name: 'FetchFailed'): error is FetchFailed =>
        isFailedNamed(error, name),
})

/** The body `url` answers, checked against `schema`, or the `FetchFailed` it was refused with: one request, 54.7. */
async function answeredFor<T>(
    url: string | URL,
    options: FetchOptions<T>,
): Promise<T | FetchFailed> {
    let asking: FetchOptions<T> = options
    if (options.as === 'json') {
        const headers = new Headers(options.headers)
        if (!headers.has('accept')) headers.set('accept', 'application/json')
        asking = { ...options, headers }
    }
    const body = await asked(url, asking)
    if (isFailed(body)) return body as FetchFailed
    if (options.schema === undefined) return body as T
    const result = runSchema(options.schema, body)
    return result.issues === null
        ? (result.value as T)
        : fetchFailed({ status: null, reason: 'shape' })
}

/** 24.13 — the request, as a span where `abide:fetch` is enabled, and with nothing measured where not. */
function asked<T>(
    url: string | URL,
    options: FetchOptions<T>,
): Promise<unknown> {
    if (!FETCH_LOG.enabled() || !URL.canParse(url, NO_ORIGIN))
        return requested(url, options, undefined)
    const { origin, pathname } = new URL(url, NO_ORIGIN)
    const method = options.method?.toUpperCase() ?? 'GET'
    // Its query is where a key travels, and is not written.
    const attributes = {
        'http.request.method': method,
        'url.full': `${origin}${pathname}`,
    }
    return TRACE.spanned(
        {
            namespace: FETCH_NAMESPACE,
            name: `${method} ${origin}${pathname}`,
            kind: 'client',
            attributes,
        },
        () => requested(url, options, attributes),
        isFailed,
    )
}

async function requested<T>(
    url: string | URL,
    options: FetchOptions<T>,
    attributes: Record<string, string | number> | undefined,
): Promise<unknown> {
    const { as, schema: _schema, ...init } = options
    // 54.8 — THE WORK THIS IS CALLED IN IS WHAT ENDS IT, as it ends a `pipe`'s item and a thread
    // (57.13, 55.8): a replaced `memo` run left its request going. `null` is `fetch`'s own "none".
    if (init.signal === undefined) init.signal = abortSignal()
    let response: Response
    try {
        response = await fetch(url, init)
    } catch (thrown) {
        // 54.8 — an abort is thrown as it is.
        if (init.signal?.aborted) throw init.signal.reason
        const failure = fetchFailed({ status: null, reason: 'network' })
        // 54.27 — what `fetch` threw — a refused certificate, a name nothing resolves — for the
        // app to read. `problemOf` sends no `cause`, so it never leaves this server.
        failure.cause = thrown
        return failure
    }
    if (attributes !== undefined)
        attributes['http.response.status_code'] = response.status
    if (!response.ok) return refusedBy(response)
    // 54.10 — handed back past the status check alone: what it carries is the caller's to read.
    return as === 'response' ? response : readBody(response, as)
}

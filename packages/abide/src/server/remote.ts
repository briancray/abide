// THE CLIENT FOR AN APP — what the shell (`shell.ts`), `call`, `watch`, `openapi` and `mcp` talk to it
// with: over http to the app a command reached (38.280), or to the build booted in this process.
// `ABIDE_APP_TOKEN` is the bearer sent over http (36.6), and is read nowhere else.

import { patchedCopy } from '#shared/applyPatch.ts'
import { isTransient } from '#shared/Failed.ts'
import { thrownError } from '#shared/filledSegments.ts'
import { eventsOf, framingOf } from '#shared/framing.ts'
import { HandlerRoute } from '#shared/HandlerRoute.ts'
import { IN_PROCESS_ORIGIN } from '#shared/IN_PROCESS_ORIGIN.ts'
import { firstMatch, partsOf } from '#shared/matchRoute.ts'
import type { PatchOp } from '#shared/reactive/patchLog.ts'
import { rankRoutes } from '#shared/routePattern.ts'
import type { Method } from '#shared/rpc.ts'
import { argsInURL, rpcRequest } from '#shared/rpcRequest.ts'

import type { App } from './createApp.ts'
import type { Mount } from './mountHandlers.ts'

/** How a command sends a request to the app it talks to: the address below the app, and the init. */
export type Send = (address: string, init: RequestInit) => Promise<Response>

/** The headers a call to a running app carries: `ABIDE_APP_TOKEN` as the bearer, where set. */
export function remoteHeaders(): Record<string, string> {
    const token = process.env.ABIDE_APP_TOKEN
    return token === undefined ? {} : { authorization: `Bearer ${token}` }
}

/** Sends to the running app at `url`, with no trailing slash, carrying `remoteHeaders`. */
export function sendTo(url: string): Send {
    return (address, init) => {
        const headers = new Headers(init.headers)
        for (const [name, value] of Object.entries(remoteHeaders()))
            headers.set(name, value)
        return fetch(`${url}${address}`, { ...init, headers })
    }
}

/** Sends to `app`, booted in this process. 38.280. */
export function sendHere(app: App): Send {
    return (address, init) =>
        app.fetch(new Request(`${IN_PROCESS_ORIGIN}${address}`, init))
}

// The exit codes the CLI answers a call with: 0 answered, 7 refused, 8 faulted — or, 15.19, refused
// for now rather than for good, which a script tells apart to call again.
const REFUSED = 7
const FAULTED = 8

/**
 * Calls one handler on a running app; returns the CLI's exit code and the answer's text.
 *
 * 38.8 — ONE CALL TO ONE HANDLER, spelled `invoices/getInvoice id=4310` — or `invoices/4310` where
 * the route carries the parameter — in argv and in the shell alike, and 38.61's args.
 */
export async function callHandler(
    send: Send,
    path: string,
    given: string[],
    method: string | undefined,
    handlers: Mount[],
    signal?: AbortSignal,
): Promise<{ code: number; text: string }> {
    const address = addressOf(path)
    const asked = method?.toUpperCase()
    const handler = handlerAt(handlers, address, asked)
    const args = callArgs(given)
    const guessed = asked === undefined && handler === undefined
    const sendAs = (method: Method): Promise<Response> => {
        const request = requestFor(method, address, args)
        return send(request.url, { ...request.init, signal: signal ?? null })
    }
    let answer = await sendAs(
        (asked ??
            (handler?.method as Method | undefined) ??
            (args === undefined ? 'GET' : 'POST')) as Method,
    )
    // 38.209 — a guess the app refuses as the wrong method is sent again as the one method its
    // `Allow` names, HEAD and OPTIONS aside: a 405 ran nothing, so the resend is the only call made.
    if (guessed && answer.status === 405) {
        const allowed: string[] = []
        for (const method of (answer.headers.get('allow') ?? '').split(','))
            if (!['', 'HEAD', 'OPTIONS'].includes(method.trim()))
                allowed.push(method.trim())
        if (allowed.length === 1) {
            await answer.body?.cancel()
            answer = await sendAs(allowed[0] as Method)
        }
    }
    const text = await answer.text()
    const code =
        answer.status >= 400
            ? isTransient(answer.status)
                ? FAULTED
                : REFUSED
            : 0
    return { code, text }
}

/**
 * A call's args out of the words after its address, or `undefined` where there are none.
 *
 * 38.61 — `name=value` words, kept as the text they are for the app to coerce as it coerces a query's
 * (19.7), against the schema it holds the call to; or, where the first word opens one, a JSON object.
 */
function callArgs(
    given: string[],
): Record<string, unknown> | URLSearchParams | undefined {
    // An empty word is no arg, as `call x ''` from a script means none.
    const words: string[] = []
    for (const word of given) if (word.trim() !== '') words.push(word)
    if (words.length === 0) return undefined
    if ((words[0] as string).trimStart().startsWith('{'))
        return JSON.parse(words.join(' ')) as Record<string, unknown>
    const pairs = new URLSearchParams()
    for (const word of words) {
        const at = word.indexOf('=')
        if (at < 1)
            throw new Error(
                `call: args are name=value, or one JSON object — not '${word}'`,
            )
        pairs.append(word.slice(0, at), word.slice(at + 1))
    }
    return pairs
}

/**
 * The handler `address` names: its route as written (`media/[id]`), or an address its route matches
 * (`media/4310`) — the most specific, of `method` where one is asked for.
 */
function handlerAt(
    handlers: Mount[],
    address: string,
    method: string | undefined,
): Mount | undefined {
    const rows: {
        pattern: string
        matchers: Record<string, string>
        mount: Mount
    }[] = []
    for (const mount of handlers) {
        if (method !== undefined && mount.method !== method) continue
        if (mount.address === address) return mount
        rows.push({ pattern: mount.address, matchers: mount.matchers, mount })
    }
    return firstMatch(rankRoutes(rows), partsOf(address) ?? [])?.route.mount
}

/** `path` as an address in the app: one leading slash, whether it was written or not. */
function addressOf(path: string): string {
    return `/${path.replace(/^\//, '')}`
}

/** The request calling `address` with `args` makes: a form's pairs as text, anything else as rpc. */
function requestFor(
    method: Method,
    address: string,
    args: ReturnType<typeof callArgs>,
): { url: string; init: RequestInit } {
    const route = new HandlerRoute(address)
    if (args instanceof URLSearchParams) return textRequest(method, route, args)
    // 30.3, 30.19 — refused as the message it is, as the text arm refuses it, before `rpcRequest`'s
    // default throws it as a 422 whose message names no clause.
    route.path(args, thrownError)
    return rpcRequest(method, route, args)
}

/**
 * The request a call with text args is: in the URL where its method carries them, a form where not.
 *
 * 16.9 — a route written with its parameters takes them out of the args and into the path.
 */
function textRequest(
    method: Method,
    route: HandlerRoute,
    given: URLSearchParams,
): { url: string; init: RequestInit } {
    let address = route.address
    let pairs = given
    if (route.segments !== undefined) {
        const params: Record<string, string> = {}
        pairs = new URLSearchParams()
        for (const [name, value] of given)
            if (route.names.has(name)) params[name] = value
            else pairs.append(name, value)
        // Thrown as the message it is, which the command line prints.
        address = route.path(params, thrownError)
    }
    if (argsInURL(method))
        return { url: `${address}?${pairs}`, init: { method } }
    return {
        url: address,
        init: {
            method,
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: pairs.toString(),
        },
    }
}

/**
 * Follows a `GET` of the app `send` reaches as an event stream, printing its value and its value after each
 * patch; returns the exit code.
 *
 * 38.69, 18.20 — THE EVENT STREAM ANY CLIENT MAY ASK A FOLLOWED `GET` FOR, read by one: `event: value`
 * replaces what is held and `event: patch` is JSON Patch applied over it. A handler the server does
 * not follow — one built per request — answers once, and is printed once.
 */
export async function watch(
    send: Send,
    address: string,
    given: string[],
    signal?: AbortSignal,
): Promise<number> {
    const request = requestFor('GET', addressOf(address), callArgs(given))
    const answer = await send(request.url, {
        ...request.init,
        headers: {
            ...(request.init.headers as Record<string, string> | undefined),
            accept: 'text/event-stream',
        },
        signal: signal ?? null,
    })
    if (!answer.ok) {
        console.error(`watch: ${await answer.text()}`)
        return 1
    }
    const type = answer.headers.get('content-type') ?? ''
    if (framingOf(type) !== 'sse' || answer.body === null) {
        console.log(await answer.text())
        return 0
    }
    let held: unknown
    for await (const event of eventsOf(answer.body)) {
        if (event.name === 'value') held = JSON.parse(event.data)
        else if (event.name === 'patch')
            // 18.49 — as a browser's copy takes one: a patch may replace the value whole.
            held = patchedCopy(held, JSON.parse(event.data) as PatchOp[])
        else {
            // A refresh the handler refused: what is held stays, and the refusal is said.
            if (event.name === 'error') console.error(`watch: ${event.data}`)
            continue
        }
        console.log(JSON.stringify(held))
    }
    return 0
}

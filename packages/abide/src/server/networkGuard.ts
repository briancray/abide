// 38.340-38.344, 44.127 — THE NATIVE APP'S NETWORK LISTENER, guarded: a host this machine does not
// answer to is refused before the app sees it, the window's credential never crosses it, and under
// `network: true` no login travels it in the clear.

import { hostname, networkInterfaces } from 'node:os' // bun exposes neither the interfaces' addresses nor the host name

import { bearerOf } from './bearerOf.ts'
import { listedOrigin } from './config.ts'
import { cookieOf } from './cookieOf.ts'
import type { ListenerGuard } from './createApp.ts'
import { dropWindowCredential } from './nativeWindow.ts'
import { plainAnswer } from './plainAnswer.ts'
import { PRINCIPAL_COOKIE } from './PRINCIPAL_COOKIE.ts'

/** The guard of the network listener `onLauncher`'s `network` opens. 38.340. */
export function networkGuard(network: true | 'http'): ListenerGuard {
    return {
        admit(request, secure) {
            // 38.344 — a name this machine does not answer to is a page of another site reaching
            // it through DNS that names this machine's address.
            if (!answersTo(request, secure))
                return plainAnswer(
                    'this host is not one this app answers to. RULEBOOK 38.344',
                    421,
                )
            dropWindowCredential(request)
            if (
                network === true &&
                !secure &&
                (cookieOf(request, PRINCIPAL_COOKIE) !== undefined ||
                    bearerOf(request) !== undefined)
            )
                return plainAnswer(
                    'a login is not sent over plain http on the network. RULEBOOK 38.342',
                    403,
                )
            return undefined
        },
        answered(response, secure) {
            if (network !== true || secure) return response
            return withoutSealCookie(response)
        },
    }
}

/**
 * Whether `request`'s `host` names one of this machine's addresses, its host name, or an origin
 * `ABIDE_URL` or `ABIDE_ORIGINS` lists. 38.344. Read per request: an address a network hands out moves.
 */
function answersTo(request: Request, secure: boolean): boolean {
    const host = request.headers.get('host')
    if (host === null) return false
    const parsed = URL.parse(`http://${host}`)
    if (parsed === null) return false
    if (listedOrigin(`${secure ? 'https' : 'http'}://${host}`) !== undefined)
        return true
    const name = parsed.hostname.toLowerCase()
    // `URL` keeps an IPv6 host in brackets
    const address = name.startsWith('[') ? name.slice(1, -1) : name
    const own = hostname().toLowerCase()
    const bare = own.endsWith('.local') ? own.slice(0, -'.local'.length) : own
    if (name === bare || name === `${bare}.local`) return true
    for (const entries of Object.values(networkInterfaces()))
        for (const entry of entries ?? [])
            if (entry.address.toLowerCase() === address) return true
    return false
}

/** 38.343 — `response` with no `set-cookie` of a seal. */
function withoutSealCookie(response: Response): Response {
    const cookies = response.headers.getSetCookie()
    let sealed = false
    for (const cookie of cookies)
        if (cookie.startsWith(`${PRINCIPAL_COOKIE}=`)) sealed = true
    if (!sealed) return response
    const headers = new Headers(response.headers)
    headers.delete('set-cookie')
    for (const cookie of cookies)
        if (!cookie.startsWith(`${PRINCIPAL_COOKIE}=`))
            headers.append('set-cookie', cookie)
    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
    })
}

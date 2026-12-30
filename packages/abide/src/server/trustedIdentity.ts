// 54.28-54.30 — A CALLER NAMED BY THE PROXY IN FRONT OF THE APP: a single sign-on gateway that has
// already authenticated whoever it forwards, and says who in a header. The header is believed only
// on a request whose PEER is one of the proxies — `request.ip`, the socket's address, never a header
// anyone can write, matched against addresses, names looked up or a function the app hands — and the claims
// are presumed for that request alone, as `App.run`'s are, with no cookie sealed.
import type { Middleware } from '#shared/Middleware.ts'

import { presumePrincipal } from './principal.ts'
import { proxyCheck } from './proxyCheck.ts'
import { type ReceivedFrom, request } from './requestScope.ts'

/**
 * A rung signing in the caller a trusted proxy names in `header`, as the claims `claims` makes of the
 * header's value; a request from anywhere else, or carrying no such header, passes as it came.
 */
export function trustedIdentity(options: {
    /** The header the proxy names the caller in: `'x-forwarded-user'`, say. */
    header: string
    /**
     * The proxies: each an address, a subnet or a host name looked up — `'::1'`, `'10.0.0.0/8'`,
     * `'gateway.internal'` — or a function answering whether a peer is one, or the list, so one kept
     * in the app's config is read as a request asks.
     */
    proxies:
        | readonly string[]
        | ((
              peer: NonNullable<ReceivedFrom>,
              request: Request,
          ) => boolean | readonly string[])
    /** The claims the caller is signed in as, made of the header's value. */
    claims: (value: string) => Record<string, unknown>
}): Middleware {
    const isProxy = proxyCheck(options.proxies)
    return (next, { request: asked }) => {
        const value = asked.headers.get(options.header)
        // 54.29 — a header any caller can write is read only from a peer that is a proxy.
        const peer = request.ip()
        if (
            value === null ||
            value === '' ||
            peer === null ||
            peer === 'in-process'
        )
            return next()
        const entered = (trusted: boolean) => {
            if (trusted)
                void presumePrincipal(options.claims(value), 'trustedIdentity')
            return next()
        }
        const trusted = isProxy(peer, asked)
        // A promise only where a name is listed: addresses and a predicate answer at once.
        return typeof trusted === 'boolean'
            ? entered(trusted)
            : trusted.then(entered)
    }
}

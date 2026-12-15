// 26.30 — THE SEAL HANDED OVER: a browser signed in to the app sends the native app — or a command —
// the seal it is signed in with, to the loopback address the one signing in listens at, which keeps it
// (38.290) and sends it as a bearer (26.28) from then on.
//
// ONLY TO LOOPBACK: the seal is the browser's sign-in, and a `return` naming any other host would hand
// it to whoever runs that host.

import { SIGNIN_ADDRESS } from '#shared/ADDRESSES.ts'
import { refuse } from '#shared/refuse.ts'
import { rpc } from '#shared/rpc.ts'

import { mountedOwn } from './mountHandlers.ts'
import { handedSeal } from './principal.ts'

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

/** Whether `url` is an http address on this machine alone. */
export function isLoopbackUrl(url: URL): boolean {
    return url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)
}

const signInHandler = rpc(
    async (args: { return?: string | undefined }) => {
        const back = URL.parse(args.return ?? '')
        if (back === null || !isLoopbackUrl(back))
            return refuse(
                400,
                'return must name an http address on this machine. RULEBOOK 26.30.',
            )
        const seal = await handedSeal()
        if (seal === undefined)
            return refuse(
                401,
                'Sign in to the app in this browser, then try again.',
            )
        back.searchParams.set('seal', seal)
        return new Response(null, {
            status: 303,
            headers: { location: back.href, 'cache-control': 'no-store' },
        })
    },
    { publish: { mcp: false, cli: false, openapi: false } },
)

/** The handler `/__abide/signin/native` is answered by. */
export const SIGNIN_MOUNT = mountedOwn(SIGNIN_ADDRESS, 'signIn', signInHandler)

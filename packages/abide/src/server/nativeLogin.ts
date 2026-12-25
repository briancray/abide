// 26.30 — THE SEAL HANDED OVER: a browser logged in to the app sends the native app — or a command —
// the seal it is logged in with, to the loopback address the one logging in listens at, which keeps
// it (38.287) and sends it as a bearer (26.28) from then on.
//
// ONLY TO LOOPBACK: the seal is the browser's login, and a `return` naming any other host would hand
// it to whoever runs that host.
//
// AN ANONYMOUS BROWSER IS SENT TO THE APP'S LOGIN PAGE (`ABIDE_LOGIN_URL`, 36.26) with a `return` of
// this same request — built here from the app's own origin, never from what the request carries, so
// the page can only send the browser back to this app — and is refused if it comes back anonymous
// still, rather than sent round again.

import { LOGIN_ADDRESS } from '#shared/ADDRESSES.ts'
import { mounted } from '#shared/mount.ts'
import { refuse } from '#shared/refuse.ts'
import { rpc } from '#shared/rpc.ts'
import { UNLISTED } from '#shared/UNLISTED.ts'

import { loginUrl, ownOrigin } from './config.ts'
import { LOOPBACK } from './LOOPBACK.ts'
import { mountedOwn } from './mountHandlers.ts'
import { handedSeal } from './principal.ts'
import { request, responseWritten } from './requestScope.ts'
import { response } from './response.ts'

const LOOPBACK_HOSTS = new Set([LOOPBACK, 'localhost', '[::1]'])

/** Whether `url` is an http address on this machine alone. */
export function isLoopbackUrl(url: URL): boolean {
    return url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)
}

const loginHandler = rpc(
    async (args: {
        return?: string | undefined
        returned?: string | undefined
    }) => {
        const back = URL.parse(args.return ?? '')
        if (back === null || !isLoopbackUrl(back))
            return refuse(
                400,
                'return must name an http address on this machine. RULEBOOK 26.30.',
            )
        const seal = await handedSeal()
        if (seal !== undefined) {
            back.searchParams.set('seal', seal)
            return redirected(back.href)
        }
        const page = loginUrl()
        if (page === undefined || args.returned !== undefined)
            return refuse(
                401,
                page === undefined
                    ? 'This app has no login (ABIDE_LOGIN_URL). RULEBOOK 26.30.'
                    : 'Log in to the app in this browser, then try again. RULEBOOK 26.30.',
            )
        const origin = ownOrigin(request().url)
        const self = new URL(`${origin}${mounted(LOGIN_ADDRESS)}`)
        self.searchParams.set('return', back.href)
        self.searchParams.set('returned', '1')
        const login = new URL(
            page.includes('://') ? page : `${origin}${mounted(page)}`,
        )
        login.searchParams.set('return', self.href)
        return redirected(login.href)
    },
    UNLISTED,
)

/** A 303 to `location`, never stored: the seal rides in it. */
function redirected(location: string): undefined {
    responseWritten('login').headers.set('cache-control', 'no-store')
    return response.redirect(location, 303)
}

/** The handler `/__abide/login/native` is answered by. */
export const LOGIN_MOUNT = mountedOwn(LOGIN_ADDRESS, 'login', loginHandler)

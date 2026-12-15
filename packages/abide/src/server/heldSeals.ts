// 38.290 — THE SEAL AN APP HANDED OVER (26.30), kept in the platform's keychain under the URL of the
// app that handed it, and sent as the bearer (26.28) of every call made to that app over https —
// the command line's, the native app's update check's and `abide build --publish`'s.
//
// OVER HTTPS ALONE: the seal signs its holder in until it lapses, and plain http would show it to
// every hop between. A seal refreshed in an answer (26.29) replaces the one kept.

import { SIGNIN_ADDRESS } from '#shared/ADDRESSES.ts'
import { randomToken } from '#shared/randomToken.ts'

import { LOOPBACK } from './LOOPBACK.ts'
import { SEAL_HEADER } from './SEAL_HEADER.ts'
import { SIGN_IN_TIMEOUT_MILLISECONDS } from './SIGN_IN_TIMEOUT_MILLISECONDS.ts'
import { withoutTrailingSlash } from './withoutTrailingSlash.ts'

/** Where seals are kept: the platform's keychain, through Bun's — a test swaps it for a map. */
export const SEALS: {
    get: (app: string) => Promise<string | null>
    set: (app: string, seal: string) => Promise<void>
} = {
    get: (app) => Bun.secrets.get({ service: SERVICE, name: app }),
    set: (app, seal) =>
        Bun.secrets.set({ service: SERVICE, name: app, value: seal }),
}

const SERVICE = 'abide'

/** The headers a call to the app at `app` carries: the seal kept for it as the bearer, over https. */
export async function sealedHeaders(
    app: string,
): Promise<Record<string, string>> {
    if (!app.startsWith('https://')) return {}
    const seal = await SEALS.get(withoutTrailingSlash(app)).catch(() => null)
    return seal === null ? {} : { authorization: `Bearer ${seal}` }
}

/** 26.29 — keeps the seal `answer` refreshed, for the app at `app`. */
export async function keepRefreshed(
    app: string,
    answer: Response,
): Promise<void> {
    const refreshed = answer.headers.get(SEAL_HEADER)
    if (refreshed !== null && app.startsWith('https://'))
        await SEALS.set(withoutTrailingSlash(app), refreshed).catch(() => {})
}

/**
 * 38.291 — signs in to the app at `app`: opens its sign-in (26.30) with `open`, listening on loopback
 * for the seal it hands back, and keeps it. Rejects where none arrives within `within` milliseconds.
 */
export async function signIn(
    app: string,
    open: (url: string) => void,
    within = SIGN_IN_TIMEOUT_MILLISECONDS,
): Promise<void> {
    const base = withoutTrailingSlash(app)
    const nonce = randomToken(16, 'hex')
    const { promise, resolve } = Promise.withResolvers<string>()
    const listener = Bun.serve({
        hostname: LOOPBACK,
        port: 0,
        fetch(request) {
            const url = new URL(request.url)
            const seal = url.searchParams.get('seal')
            if (url.pathname !== `/${nonce}` || seal === null)
                return new Response('not found', { status: 404 })
            resolve(seal)
            return new Response(
                `Signed in to ${base}. You can close this tab.`,
                {
                    headers: { 'content-type': 'text/plain; charset=utf-8' },
                },
            )
        },
    })
    const back = `http://${LOOPBACK}:${listener.port}/${nonce}`
    let seal: string | undefined
    try {
        open(`${base}${SIGNIN_ADDRESS}?return=${encodeURIComponent(back)}`)
        seal = await Promise.race([
            promise,
            Bun.sleep(within).then(() => undefined),
        ])
    } finally {
        // NOT FORCED, so the page telling the browser it is signed in reaches it.
        void listener.stop()
    }
    if (seal === undefined)
        throw new Error(
            `no sign-in reached this machine within ${Math.round(within / 1000)} seconds. RULEBOOK 38.291.`,
        )
    await SEALS.set(base, seal)
}

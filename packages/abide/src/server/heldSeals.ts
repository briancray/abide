// 38.290 — THE SEAL AN APP HANDED OVER (26.30), kept in the platform's keychain under the URL of the
// app that handed it, and sent as the bearer (26.28) of every call made to that app over https —
// the command line's, the native app's update check's and `abide build --publish`'s.
//
// OVER HTTPS ALONE: the seal signs its holder in until it lapses, and plain http would show it to
// every hop between. A seal refreshed in an answer (26.29) replaces the one kept.

import { HEALTH_ADDRESS, LOGIN_ADDRESS } from '#shared/ADDRESSES.ts'
import { isRecord } from '#shared/isRecord.ts'
import { randomToken } from '#shared/randomToken.ts'

import { LOGIN_TIMEOUT_MILLISECONDS } from './LOGIN_TIMEOUT_MILLISECONDS.ts'
import { LOOPBACK } from './LOOPBACK.ts'
import { SEAL_HEADER } from './SEAL_HEADER.ts'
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
 * 25.7, 38.291 — whether the app at `app` can be logged in to, as its health account says: `false`
 * where it says it names no login page, and `undefined` where it says nothing a command can read — a
 * proxy in front of it asking for a login first, or a server from before 25.7 — which is not a no.
 */
export async function loginOffered(
    app: string,
    fetcher: typeof fetch = fetch,
): Promise<boolean | undefined> {
    try {
        const answer = await fetcher(
            `${withoutTrailingSlash(app)}${HEALTH_ADDRESS}`,
            { redirect: 'manual', headers: await sealedHeaders(app) },
        )
        if (!answer.ok) return undefined
        const account: unknown = await answer.json()
        return isRecord(account) && typeof account.login === 'boolean'
            ? account.login
            : undefined
    } catch {
        return undefined
    }
}

/**
 * 38.297 — the label of the native app's login item: where `APP_URL` names an https app whose health
 * account does not say it names no login page, `undefined` where not.
 */
export async function loginLabel(
    app: string | undefined,
    fetcher: typeof fetch = fetch,
): Promise<string | undefined> {
    if (app === undefined || !app.startsWith('https://')) return undefined
    if ((await loginOffered(app, fetcher)) === false) return undefined
    return `Log In to ${new URL(app).host}…`
}

/**
 * 38.291 — logs in to the app at `app`: opens its login (26.30) with `open`, listening on loopback
 * for the seal it hands back, and keeps it. Rejects where none arrives within `within` milliseconds.
 */
export async function logIn(
    app: string,
    open: (url: string) => void,
    within = LOGIN_TIMEOUT_MILLISECONDS,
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
                `Logged in to ${base}. You can close this tab.`,
                {
                    headers: { 'content-type': 'text/plain; charset=utf-8' },
                },
            )
        },
    })
    const back = `http://${LOOPBACK}:${listener.port}/${nonce}`
    let seal: string | undefined
    try {
        open(`${base}${LOGIN_ADDRESS}?return=${encodeURIComponent(back)}`)
        seal = await Promise.race([
            promise,
            Bun.sleep(within).then(() => undefined),
        ])
    } finally {
        // NOT FORCED, so the page telling the browser it is logged in reaches it.
        void listener.stop()
    }
    if (seal === undefined)
        throw new Error(
            `no login reached this machine within ${Math.round(within / 1000)} seconds. RULEBOOK 38.291.`,
        )
    await SEALS.set(base, seal)
}

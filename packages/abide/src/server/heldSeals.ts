// 38.287 — THE SEAL AN APP HANDED OVER (26.30), kept in the platform's keychain under the URL of the
// app that handed it, and sent as the bearer (26.28) of every call made to that app over https —
// the command line's, the native app's update check's and `abide build --publish`'s.
//
// OVER HTTPS ALONE: the seal signs its holder in until it lapses, and plain http would show it to
// every hop between. A seal refreshed in an answer (26.29) replaces the one kept.

import { HEALTH_ADDRESS, LOGIN_ADDRESS } from '#shared/ADDRESSES.ts'
import { isRecord } from '#shared/isRecord.ts'
import { randomToken } from '#shared/randomToken.ts'

import { LOOPBACK } from './LOOPBACK.ts'
import { SEAL_HEADER } from './SEAL_HEADER.ts'
import { withoutTrailingSlash } from './withoutTrailingSlash.ts'

/** 38.288 — how long `login` waits for the browser to hand the seal back: a person logging in. */
const LOGIN_TIMEOUT_MILLISECONDS = 5 * 60 * 1000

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
 * `url` fetched as a call to the app at `app`: carrying the seal kept for it, and keeping a seal the
 * answer refreshes. 38.287.
 */
export async function sealedFetch(
    app: string,
    url: string,
    init: RequestInit = {},
    fetcher: typeof fetch = fetch,
): Promise<Response> {
    const headers = new Headers(init.headers)
    // 38.287 — a caller's own `authorization` is sent as it named it.
    for (const [name, value] of Object.entries(await sealedHeaders(app)))
        if (!headers.has(name)) headers.set(name, value)
    const answer = await fetcher(url, { ...init, headers })
    await keepRefreshed(app, answer)
    return answer
}

/**
 * The health account (25.1) the app at `app` answers, read with the seal kept for it, or `undefined`
 * where it answers none a command can read — a proxy in front of it asking for a login first, an
 * account its middleware keeps, a server too old, or none reached in time.
 */
export async function healthOf(
    app: string,
    fetcher: typeof fetch = fetch,
): Promise<Record<string, unknown> | undefined> {
    try {
        const base = withoutTrailingSlash(app)
        const answer = await sealedFetch(
            base,
            `${base}${HEALTH_ADDRESS}`,
            {
                redirect: 'manual',
                signal: AbortSignal.timeout(HEALTH_TIMEOUT_MILLISECONDS),
            },
            fetcher,
        )
        if (!answer.ok) return undefined
        const account: unknown = await answer.json()
        return isRecord(account) ? account : undefined
    } catch {
        return undefined
    }
}

const HEALTH_TIMEOUT_MILLISECONDS = 5000

/**
 * 25.7, 38.288 — whether the app at `app` can be logged in to, as its health account says: `false`
 * where it says it names no login page, and `undefined` where it says nothing a command can read,
 * which is not a no.
 */
export async function loginOffered(
    app: string,
    fetcher: typeof fetch = fetch,
): Promise<boolean | undefined> {
    const account = await healthOf(app, fetcher)
    return typeof account?.login === 'boolean' ? account.login : undefined
}

/**
 * 38.294 — the label of the native app's login item: where `APP_URL` names an https app whose health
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
 * 38.288 — logs in to the app at `app`: opens its login (26.30) with `open`, listening on loopback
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
            `no login reached this machine within ${Math.round(within / 1000)} seconds. RULEBOOK 38.288.`,
        )
    await SEALS.set(base, seal)
}

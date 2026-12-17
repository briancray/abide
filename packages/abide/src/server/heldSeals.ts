// 38.287 — THE SEAL AN APP HANDED OVER (26.30), kept in the platform's keychain under the URL of the
// app that handed it, and sent as the bearer (26.28) of every call made to that app over https or to
// this machine — the command line's, the native app's update check's, `abide build --publish`'s and
// `principal.at`'s.
//
// OVER HTTPS OR LOOPBACK ALONE: the seal signs its holder in until it lapses, and plain http would
// show it to every hop between — save http to this machine, which has no hop between, and is where
// `abide dev` serves the web build. A seal refreshed in an answer (26.29) replaces the one kept.

import { HEALTH_ADDRESS, LOGIN_ADDRESS } from '#shared/ADDRESSES.ts'
import { isRecord } from '#shared/isRecord.ts'
import { randomToken } from '#shared/randomToken.ts'
import { refuse } from '#shared/refuse.ts'
import { withoutTrailingSlash } from '#shared/withoutTrailingSlash.ts'

import { LOOPBACK } from './LOOPBACK.ts'
import { isLoopbackUrl } from './nativeLogin.ts'
import { opened } from './opened.ts'
import { SEAL_HEADER } from './SEAL_HEADER.ts'

/** 38.288 — how long `login` waits for the browser to hand the seal back: a person logging in. */
const LOGIN_TIMEOUT_MILLISECONDS = 5 * 60 * 1000

/** Where seals are kept: the platform's keychain, through Bun's — a test swaps it for a map. */
export const SEALS: {
    get: (app: string) => Promise<string | null>
    set: (app: string, seal: string) => Promise<void>
    delete: (app: string) => Promise<void>
} = {
    get: (app) => Bun.secrets.get({ service: SERVICE, name: app }),
    set: (app, seal) =>
        Bun.secrets.set({ service: SERVICE, name: app, value: seal }),
    delete: async (app) => {
        await Bun.secrets.delete({ service: SERVICE, name: app })
    },
}

/** Where a login is opened: the platform's browser — a test swaps it for one that logs in at once. */
export const LOGIN_BROWSER: { open: (url: string) => void } = {
    open: (url) => opened(url),
}

const SERVICE = 'abide'

/** Whether a seal may travel to the app at `app`: over https, or over http to this machine. */
function sealTravels(app: string): boolean {
    const url = URL.parse(app)
    return url !== null && (url.protocol === 'https:' || isLoopbackUrl(url))
}

/** The headers a call to the app at `app` carries: the seal kept for it as the bearer, where it travels. */
export async function sealedHeaders(
    app: string,
): Promise<Record<string, string>> {
    if (!sealTravels(app)) return {}
    const seal = await SEALS.get(withoutTrailingSlash(app)).catch(() => null)
    return seal === null ? {} : { authorization: `Bearer ${seal}` }
}

/** 26.29 — keeps the seal `answer` refreshed, for the app at `app`. */
export async function keepRefreshed(
    app: string,
    answer: Response,
): Promise<void> {
    const refreshed = answer.headers.get(SEAL_HEADER)
    if (refreshed !== null && sealTravels(app))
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

/** 38.330 — what a web build's health account says it offers: a login (25.7) and a release feed (25.8). */
export type Offered = { login: boolean; releases: boolean }

/** 38.330 — what is offered before any account is read: a yes, since an account unread is not a no. */
export const OFFERED_UNREAD: Offered = { login: true, releases: true }

/**
 * 25.7, 25.8, 38.288, 38.330 — what the app at `app` offers, as its health account says. A field the
 * account does not carry — none read, offline, a proxy asking for a login first, a server from before
 * the field — keeps what `last` answered for it, so a menu does not flap with the network.
 */
export async function offeredBy(
    app: string,
    last: Offered,
    fetcher: typeof fetch = fetch,
): Promise<Offered> {
    const account = await healthOf(app, fetcher)
    return {
        login: typeof account?.login === 'boolean' ? account.login : last.login,
        releases:
            typeof account?.releases === 'boolean'
                ? account.releases
                : last.releases,
    }
}

/** 38.294 — the label of the native app's login item, where a seal travels to `APP_URL` and it offers a login. */
export function loginLabel(
    app: string | undefined,
    offered: Offered,
): string | undefined {
    if (app === undefined || !sealTravels(app) || !offered.login)
        return undefined
    return `Log In to ${new URL(app).host}…`
}

/**
 * 38.288 — logs in to the app at `app`: opens its login (26.30) with `open`, listening on loopback
 * for the seal it hands back, and keeps it. Refuses an app a seal does not travel to (neither https nor on this machine), or that its health
 * account, read through `fetcher`, says offers no login, and one that sends no seal within `within`
 * milliseconds.
 *
 * THE ONE LOGIN: the `login` command's, the `login` role's (38.294) and `principal.at`'s (26.35).
 */
export async function logIn(
    app: string,
    open: (url: string) => void = LOGIN_BROWSER.open,
    within = LOGIN_TIMEOUT_MILLISECONDS,
    fetcher: typeof fetch = fetch,
): Promise<void> {
    const base = withoutTrailingSlash(app)
    if (!sealTravels(base))
        throw refuse(
            400,
            `${base} is neither https nor on this machine, and a seal is kept and sent over nothing else. RULEBOOK 38.287, 38.288.`,
        )
    if (!(await offeredBy(base, OFFERED_UNREAD, fetcher)).login)
        throw refuse(
            404,
            `${base} names no login page (APP_LOGIN_URL). RULEBOOK 38.288.`,
        )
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
        throw refuse(
            408,
            `no login reached this machine within ${Math.round(within / 1000)} seconds. RULEBOOK 38.288.`,
        )
    await SEALS.set(base, seal)
}

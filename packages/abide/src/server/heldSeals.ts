// 38.287 — THE SEAL A DEVICE LOGIN ANSWERED (26.43), kept in the platform's keychain under the URL of the
// app that handed it, and sent as the bearer (26.28) of every call made to that app over https or to
// this machine — the command line's, the native app's update check's, `abide build --publish`'s and
// `principal.at`'s.
//
// OVER HTTPS OR LOOPBACK ALONE: the seal signs its holder in until it lapses, and plain http would
// show it to every hop between — save http to this machine, which has no hop between, and is where
// `abide dev` serves the web build. A seal refreshed in an answer (26.29) replaces the one kept.
//
// 38.357 — A MACHINE NOBODY LOGS IN ON has no browser and often no keychain: `ABIDE_TOKEN` holds the
// seal its web build issued it (26.38), sent to that app alone in place of any kept.
//
// 38.361 — THE NATIVE APP'S OWN SERVER IS SENT THE WINDOW'S SEAL by a command of its executable, so the
// command calls as whoever the window is signed in as, with no login of its own.

import { hostname } from 'node:os' // Bun has no hostname api: the name a device login is approved under

import {
    DEVICE_CODE_ADDRESS,
    DEVICE_TOKEN_ADDRESS,
    HEALTH_ADDRESS,
} from '#shared/ADDRESSES.ts'
import { isRecord } from '#shared/isRecord.ts'
import { namedLogger, TRACE } from '#shared/log.ts'
import { messageOf } from '#shared/messageOf.ts'
import { refuse } from '#shared/refuse.ts'
import { withoutTrailingSlash } from '#shared/withoutTrailingSlash.ts'

import { shownName, webBuildUrl, webSeal } from './config.ts'
import { DEVICE_GRANT } from './deviceLogin.ts'
import { isLoopbackUrl } from './isLoopbackUrl.ts'
import { opened } from './opened.ts'
import { SEAL_HEADER } from './SEAL_HEADER.ts'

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

/** 38.288 — what a device login started answers, for a person to approve it (26.30). */
export type DeviceStarted = {
    userCode: string
    verificationUri: string
    verificationUriComplete: string
}

/**
 * Where a login is approved: the platform's browser, opened on the approval page with the code in it —
 * a test swaps it for one that approves at once. Where no browser opens, as over ssh, the person
 * opens the page the command printed on a machine of their own.
 */
export const LOGIN_BROWSER: {
    open: (started: DeviceStarted) => void | Promise<void>
} = {
    open: (started) => {
        try {
            opened(started.verificationUriComplete)
        } catch {}
    },
}

const SERVICE = 'abide'

/** Whether a seal may travel to the app at `app`: over https, or over http to this machine. */
function sealTravels(app: string): boolean {
    const url = URL.parse(app)
    return url !== null && (url.protocol === 'https:' || isLoopbackUrl(url))
}

/** 38.357 — the seal `ABIDE_TOKEN` holds, where the app at `app` is the web build it is for. */
function configuredSeal(app: string): string | undefined {
    const web = webBuildUrl()
    return web !== undefined &&
        withoutTrailingSlash(web) === withoutTrailingSlash(app)
        ? webSeal()
        : undefined
}

/** 38.359 — refuses `action` for an app the machine is signed in to by its settings. */
function refuseConfigured(app: string, action: string): void {
    if (configuredSeal(app) !== undefined)
        throw refuse(
            409,
            `${app} is signed in to with ABIDE_TOKEN, so there is nothing to ${action}. Unset it to log in here. RULEBOOK 38.359.`,
        )
}

/** 26.35 — forgets the seal kept for the app at `app`. */
export async function forgetSeal(app: string): Promise<void> {
    refuseConfigured(app, 'forget')
    await SEALS.delete(app)
}

const PRINCIPAL_LOG = namedLogger('abide:principal')
let warnedUnsent = false

/** The server the native app serves, and what reads the seal its window is signed in with. 38.361. */
const OWN_SERVER: {
    app: string | undefined
    seal: () => Promise<string | undefined>
} = { app: undefined, seal: async () => undefined }

/** Sends `app`, the server the native app serves, what `seal` answers at each request. 38.361. */
export function sendWindowSeal(
    app: string,
    seal: () => Promise<string | undefined>,
): void {
    OWN_SERVER.app = withoutTrailingSlash(app)
    OWN_SERVER.seal = seal
}

/**
 * The seal a call to the app at `app` carries as its bearer, and whether one its answer refreshes is
 * kept in the keychain: the window's (38.361), else `ABIDE_TOKEN` (38.357), else the one kept — each
 * of the last two only where it travels.
 */
async function sealFor(
    app: string,
): Promise<{ seal: string | undefined; keepsRefreshed: boolean }> {
    if (OWN_SERVER.app === app) {
        const seal = await OWN_SERVER.seal()
        // A window's seal in the keychain would outlast the window's sign-out.
        if (seal !== undefined) return { seal, keepsRefreshed: false }
    }
    const configured = configuredSeal(app)
    if (!sealTravels(app)) {
        // 38.358 — ONCE: every call to the app would say it again.
        if (configured !== undefined && !warnedUnsent) {
            warnedUnsent = true
            PRINCIPAL_LOG.warning(
                `ABIDE_TOKEN is not sent to ${app}, which is neither https nor on this machine. RULEBOOK 38.358.`,
            )
        }
        return { seal: undefined, keepsRefreshed: false }
    }
    if (configured !== undefined)
        return { seal: configured, keepsRefreshed: false }
    const kept = await SEALS.get(app).catch(() => null)
    return { seal: kept ?? undefined, keepsRefreshed: true }
}

/**
 * `url` fetched as a call to the app at `app`: carrying the seal `sealFor` it, and keeping one the
 * answer refreshes (26.29). 38.287.
 */
export async function sealedFetch(
    app: string,
    url: string,
    init: RequestInit = {},
    fetcher: typeof fetch = fetch,
): Promise<Response> {
    const base = withoutTrailingSlash(app)
    const headers = new Headers(init.headers)
    const { seal, keepsRefreshed } = await sealFor(base)
    // 38.287 — a caller's own `authorization` is sent as it named it.
    if (seal !== undefined && !headers.has('authorization'))
        headers.set('authorization', `Bearer ${seal}`)
    const answer = await fetcher(url, { ...init, headers })
    const refreshed = answer.headers.get(SEAL_HEADER)
    if (refreshed !== null && keepsRefreshed)
        await SEALS.set(base, refreshed).catch(() => {})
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

/** 38.294 — the label of the native app's login item, where a seal travels to `ABIDE_URL` and it offers a login. */
export function loginLabel(
    app: string | undefined,
    offered: Offered,
): string | undefined {
    if (
        app === undefined ||
        !sealTravels(app) ||
        !offered.login ||
        configuredSeal(app) !== undefined
    )
        return undefined
    return `Log In to ${new URL(app).host}…`
}

/** Waits `seconds`: what a test swaps for no wait. */
export const POLL_WAIT: { wait: (seconds: number) => Promise<void> } = {
    wait: (seconds) => Bun.sleep(seconds * 1000),
}

/**
 * 38.288 — logs in to the app at `app`: starts a device login on it (26.30), hands what it answered
 * to `open`, asks for the seal at once and then at each interval until the login is approved, denied
 * or lapses (26.43), and keeps the seal. Refuses an app a seal does not travel to (neither https nor on
 * this machine), and one whose health account says it offers no login. Asked as any RFC 8628 client asks.
 *
 * THE ONE LOGIN: the `login` command's, the `login` role's (38.294) and `principal.at`'s (26.35).
 */
export async function logIn(
    app: string,
    open: (started: DeviceStarted) => void | Promise<void> = LOGIN_BROWSER.open,
): Promise<void> {
    const base = withoutTrailingSlash(app)
    refuseConfigured(base, 'log in to')
    if (!sealTravels(base))
        throw refuse(
            400,
            `${base} is neither https nor on this machine, and a seal is kept and sent over nothing else. RULEBOOK 38.287, 38.288.`,
        )
    if (!(await offeredBy(base, OFFERED_UNREAD)).login)
        throw refuse(
            404,
            `${base} names no login page (ABIDE_LOGIN_URL). RULEBOOK 38.288.`,
        )
    const client_id = shownName()
    const answer = await askDevice(base, DEVICE_CODE_ADDRESS, {
        client_id,
        name: `${client_id} on ${hostname()}`,
    })
    const { device_code: code, interval, expires_in: life } = answer
    if (typeof code !== 'string')
        throw refuse(
            502,
            `${base} did not start a device login: ${answer.error_description ?? 'it answered no device_code, so its abide is older than this one'}. RULEBOOK 38.288.`,
        )
    // AWAITED, so a test's `loginAs` has approved before the first ask, which then waits no interval.
    await open({
        userCode: String(answer.user_code),
        verificationUri: String(answer.verification_uri),
        verificationUriComplete: String(
            answer.verification_uri_complete ?? answer.verification_uri,
        ),
    })
    // RFC 8628 3.2, 3.5 — five seconds between polls where the answer names none, and five more for each
    // `slow_down`.
    let wait = typeof interval === 'number' ? interval : 5
    for (;;) {
        const polled = await askDevice(base, DEVICE_TOKEN_ADDRESS, {
            grant_type: DEVICE_GRANT,
            device_code: code,
            client_id,
        })
        if (typeof polled.access_token === 'string') {
            await SEALS.set(base, polled.access_token)
            return
        }
        if (polled.error === 'access_denied')
            throw refuse(403, 'the login was denied. RULEBOOK 38.288.')
        if (polled.error === 'expired_token')
            throw refuse(
                408,
                `the login was not approved within ${Math.round(Number(life) / 60)} minutes. RULEBOOK 38.288.`,
            )
        if (polled.error === 'slow_down') wait += 5
        else if (polled.error !== 'authorization_pending')
            throw refuse(
                502,
                `${base} answered the login with ${polled.error_description ?? polled.error ?? 'nothing this abide reads'}. RULEBOOK 38.288.`,
            )
        await POLL_WAIT.wait(wait)
    }
}

/** What the app at `base` answers one form of a device login with, a grant or an `error` (26.30, 26.43). */
async function askDevice(
    base: string,
    address: string,
    parameters: Record<string, string>,
): Promise<Record<string, unknown>> {
    const url = `${base}${address}`
    let answer: Response
    try {
        answer = await fetch(url, {
            method: 'POST',
            headers: { accept: 'application/json', ...TRACE.headers() },
            body: new URLSearchParams(parameters),
        })
    } catch (thrown) {
        throw refuse(503, `${url} could not be reached: ${messageOf(thrown)}`)
    }
    const body: unknown = await answer.json().catch(() => undefined)
    if (isRecord(body) && (answer.ok || 'error' in body)) return body
    throw refuse(
        answer.status >= 400 ? answer.status : 502,
        `${url} answered ${answer.status}. RULEBOOK 38.288.`,
    )
}

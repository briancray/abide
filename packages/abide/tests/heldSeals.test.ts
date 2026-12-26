// 38.287, 38.288 — THE SEAL A COMMAND KEEPS: answered a device login approved in a browser, kept under the app's URL, and
// sent to that app over https, or over http to this machine alone. The keychain is swapped for a map: nothing here touches it.

import { afterEach, expect, test } from 'bun:test'

import {
    type DeviceStarted,
    healthOf,
    logIn,
    loginLabel,
    OFFERED_UNREAD,
    offeredBy,
    POLL_WAIT,
    sealedFetch,
} from '#server/heldSeals.ts'
import { installServer } from '#server/installServer.ts'

import { answering } from './answering.ts'
import { bearerSentTo } from './bearerSentTo.ts'
import { keptSeals } from './keptSeals.ts'

const { kept } = keptSeals()

installServer()
const realWait = POLL_WAIT.wait
const realFetch = globalThis.fetch

/** `fetcher` as every call this process makes: `handler.at` sends through it (16.134). */
function serving(fetcher: typeof fetch): void {
    globalThis.fetch = fetcher
}

afterEach(() => {
    kept.clear()
    POLL_WAIT.wait = realWait
    globalThis.fetch = realFetch
})

// 38.287 — SENT TO THE APP IT WAS KEPT FOR, OVER HTTPS OR TO THIS MACHINE, and a refreshed one
// replaces it. THE REVERT: drop the https check in `sealTravels`; the http app off this machine is
// sent the seal. THE REVERT: drop the loopback arm; the web build `abide dev` serves is sent none,
// and its refreshed seal is not kept.
test('a kept seal is the bearer of a call to its app over https or on this machine alone — 38.287', async () => {
    kept.set('https://app.test/health', 'sealed')
    kept.set('http://app.test/health', 'sealed')
    kept.set('http://127.0.0.1:3000', 'local')
    expect(await bearerSentTo('https://app.test/health/', 'refreshed')).toBe(
        'Bearer sealed',
    )
    expect(kept.get('https://app.test/health')).toBe('refreshed')
    expect(await bearerSentTo('http://app.test/health', 'refreshed')).toBeNull()
    expect(kept.get('http://app.test/health')).toBe('sealed')
    expect(await bearerSentTo('https://other.test')).toBeNull()
    expect(await bearerSentTo('http://127.0.0.1:3000/')).toBe('Bearer local')
    await bearerSentTo('http://localhost:3000', 'refreshed')
    expect(kept.get('http://localhost:3000')).toBe('refreshed')
})

// 38.288 — `login` STARTS A DEVICE LOGIN, hands its codes to the browser, and asks for the seal at
// each interval until it is approved, keeping it — or gives up naming the clause where it is denied or
// lapses. THE REVERT: drop `SEALS.set` from `logIn`; nothing is kept. THE REVERT: drop the
// `POLL_WAIT.wait`; it asks with no interval between.
test('logging in keeps the seal a device login answers once approved, asking at its interval — 38.288', async () => {
    const waited: number[] = []
    POLL_WAIT.wait = async (seconds) => void waited.push(seconds)
    const opened: DeviceStarted[] = []
    const asked: string[] = []
    serving(
        device([pending(), failing('slow_down'), approved('handed')], asked),
    )
    await logIn('https://app.test/health/', (started) => {
        opened.push({
            userCode: started.userCode,
            verificationUri: started.verificationUri,
            verificationUriComplete: started.verificationUriComplete,
        })
    })
    expect(opened).toEqual([STARTED])
    // RFC 8628 3.5 — `slow_down` adds five seconds. THE REVERT: drop its arm; the login is refused.
    expect(waited).toEqual([5, 10])
    expect(kept.get('https://app.test/health')).toBe('handed')
    expect(asked).toContain('https://app.test/health/__abide/device/code')
    // 38.288 — THE WEB BUILD `abide dev` SERVES on this machine logs in too. THE REVERT: drop the
    // loopback arm of `sealTravels`; it is refused as not https.
    serving(device([approved('local')]))
    await logIn('http://127.0.0.1:3000', () => {})
    expect(kept.get('http://127.0.0.1:3000')).toBe('local')
    // THE REVERT: drop the `access_denied` arm from `logIn`; the denied login is refused as an answer nothing reads.
    serving(device([failing('access_denied')]))
    await expect(logIn('https://app.test', () => {})).rejects.toThrow(
        'denied. RULEBOOK 38.288',
    )
    serving(device([failing('expired_token')]))
    await expect(logIn('https://app.test', () => {})).rejects.toThrow(
        'not approved within 10 minutes. RULEBOOK 38.288',
    )
    expect(kept.has('https://app.test')).toBe(false)
})

// 38.288 — ONE LOGIN REFUSES WHAT EVERY CALLER OF IT WOULD: an app over http off this machine, whose
// seal would be kept and never sent (38.287), and one whose health account offers no login, each before
// any login is started — the `login` command's, the Log In item's and `principal.at`'s alike. THE
// REVERT: drop the https check from `sealTravels`; the http app's login is started. THE REVERT: drop
// the `offeredBy` check; the app offering none has its login started.
test('logging in refuses an app over http off this machine and one offering no login, starting nothing — 38.288', async () => {
    const asked: string[] = []
    const opened: DeviceStarted[] = []
    const open = (started: DeviceStarted) => void opened.push(started)
    serving(device([], asked))
    await expect(logIn('http://app.test', open)).rejects.toThrow(
        'is neither https nor on this machine',
    )
    serving(answering(account(false), asked))
    await expect(logIn('https://app.test', open)).rejects.toThrow(
        'names no login page',
    )
    expect(opened).toEqual([])
    expect(asked.some((address) => address.includes('/__abide/device'))).toBe(
        false,
    )
})

const STARTED: DeviceStarted = {
    userCode: 'BCDF-GHJK',
    verificationUri: 'https://app.test/__abide/device',
    verificationUriComplete: 'https://app.test/__abide/device?code=BCDF-GHJK',
}

const failing = (error: string) => Response.json({ error }, { status: 400 })
const pending = () => failing('authorization_pending')
const approved = (seal: string) =>
    Response.json({ access_token: seal, token_type: 'Bearer' })

/** An app offering a login whose device login is answered, at each ask for its seal, the next of `polls`. */
function device(polls: Response[], asked: string[] = []): typeof fetch {
    return (async (address: string | URL | Request) => {
        const url = String(address)
        asked.push(url)
        if (url.endsWith('/__abide/health')) return account(true)()
        if (url.endsWith('/__abide/device/code'))
            return Response.json({
                user_code: STARTED.userCode,
                verification_uri: STARTED.verificationUri,
                verification_uri_complete: STARTED.verificationUriComplete,
                device_code: 'device-secret',
                expires_in: 600,
                interval: 5,
            })
        return polls.shift() ?? failing('expired_token')
    }) as unknown as typeof fetch
}

/** A health account answering `login` and `releases` as given; `undefined` leaves a field out. */
const account = (login: unknown, releases?: unknown) => () =>
    Response.json({
        version: '1',
        abide: '1',
        startedAt: '',
        build: 'web',
        login,
        releases,
    })

// 25.7, 25.8, 38.288, 38.330 — WHAT A HEALTH ACCOUNT SAYS IT OFFERS, and a proxy asking for a login
// first, a server from before a field, or one not reached, is no answer rather than a no: each keeps
// what was read last, so the Mac build's menu does not flap with the network. THE REVERT: read a
// field the account does not carry as `false` in `offeredBy`; the redirect reads as no login, and
// the account from before 25.8 as no releases after they were offered.
test('the health account says what the app offers, and an account unread keeps the last answer — 25.7, 25.8, 38.288, 38.330', async () => {
    const asked: string[] = []
    expect(
        await offeredBy(
            'https://app.test/health/',
            OFFERED_UNREAD,
            answering(account(true, false), asked),
        ),
    ).toEqual({ login: true, releases: false })
    expect(asked).toEqual(['https://app.test/health/__abide/health'])
    const said = await offeredBy(
        'https://app.test',
        OFFERED_UNREAD,
        answering(account(false, true)),
    )
    expect(said).toEqual({ login: false, releases: true })
    const redirected = answering(
        () =>
            new Response(null, {
                status: 302,
                headers: { location: 'https://login.test/' },
            }),
    )
    expect(
        await offeredBy('https://app.test', OFFERED_UNREAD, redirected),
    ).toEqual(OFFERED_UNREAD)
    expect(await offeredBy('https://app.test', said, redirected)).toEqual(said)
    expect(
        await offeredBy('https://app.test', said, answering(account(true))),
    ).toEqual({ login: true, releases: true })
    expect(
        await offeredBy(
            'https://app.test',
            { login: false, releases: false },
            answering(() => {
                throw new TypeError('offline')
            }),
        ),
    ).toEqual({ login: false, releases: false })
})

// 38.294 — THE LOGIN ITEM STANDS for an ABIDE_URL a seal travels to that offers a login. THE REVERT:
// drop the `offered.login` test from `loginLabel`; the app offering no login shows the item.
test('the login item is labelled for an https or loopback app that offers a login — 38.294', () => {
    expect(loginLabel('https://app.test/health', OFFERED_UNREAD)).toBe(
        'Log In to app.test…',
    )
    expect(
        loginLabel('https://app.test', { login: false, releases: true }),
    ).toBeUndefined()
    expect(loginLabel('http://app.test', OFFERED_UNREAD)).toBeUndefined()
    expect(loginLabel('http://localhost:3000', OFFERED_UNREAD)).toBe(
        'Log In to localhost:3000…',
    )
    expect(loginLabel(undefined, OFFERED_UNREAD)).toBeUndefined()
})

// 38.278, 38.287 — THE HEALTH ACCOUNT IS READ WITH THE SEAL KEPT FOR ITS APP, the one read behind both a
// command's build check and the Mac launcher's connect check: an app whose middleware keeps its
// account behind a login answers the build only to a caller logged in. THE REVERT: fetch the account
// in `healthOf` with `fetcher` alone rather than through `sealedFetch`; no bearer is sent.
test('the health account is read carrying the seal kept for its app — 38.278, 38.287', async () => {
    kept.set('https://app.test', 'sealed')
    let bearer = null as string | null
    const fetcher = (async (_address: string, init?: RequestInit) => {
        bearer = new Headers(init?.headers).get('authorization')
        return account(true)()
    }) as typeof fetch
    expect((await healthOf('https://app.test/', fetcher))?.build).toBe('web')
    expect(bearer).toBe('Bearer sealed')
})

// 38.287 — A CALLER'S OWN `authorization` IS SENT AS IT NAMED IT: an app that carries a credential of
// its own through `handler.at` or a relayed stand-in keeps it after a `login` to the same app. THE
// REVERT: `set` the kept seal over every header the caller named; the bearer is the seal.
test("a caller's own authorization is sent over the seal kept for its app — 38.287", async () => {
    kept.set('https://app.test', 'sealed')
    const sent: (string | null)[] = []
    const fetcher = (async (_address: string, init?: RequestInit) => {
        sent.push(new Headers(init?.headers).get('authorization'))
        return new Response('ok')
    }) as typeof fetch
    await sealedFetch(
        'https://app.test',
        'https://app.test/sync',
        { headers: { authorization: 'Bearer own' } },
        fetcher,
    )
    await sealedFetch('https://app.test', 'https://app.test/sync', {}, fetcher)
    expect(sent).toEqual(['Bearer own', 'Bearer sealed'])
})

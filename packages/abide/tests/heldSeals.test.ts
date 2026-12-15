// 38.287, 38.288 — THE SEAL A COMMAND KEEPS: handed over in the browser, kept under the app's URL, and
// sent to that app over https alone. The keychain is swapped for a map: nothing here touches it.

import { afterEach, expect, test } from 'bun:test'

import {
    healthOf,
    keepRefreshed,
    logIn,
    loginLabel,
    OFFERED_UNREAD,
    offeredBy,
    sealedFetch,
    sealedHeaders,
} from '#server/heldSeals.ts'

import { answering } from './answering.ts'
import { keptSeals } from './keptSeals.ts'

const { kept } = keptSeals()

afterEach(() => kept.clear())

// 38.287 — SENT TO THE APP IT WAS KEPT FOR, OVER HTTPS, and a refreshed one replaces it. THE REVERT:
// drop the https check in `sealedHeaders`; the http app is sent the seal.
test('a kept seal is the bearer of a call to its app over https alone — 38.287', async () => {
    kept.set('https://app.test/health', 'sealed')
    kept.set('http://app.test/health', 'sealed')
    expect(await sealedHeaders('https://app.test/health/')).toEqual({
        authorization: 'Bearer sealed',
    })
    expect(await sealedHeaders('http://app.test/health')).toEqual({})
    expect(await sealedHeaders('https://other.test')).toEqual({})
    await keepRefreshed(
        'https://app.test/health',
        new Response(null, { headers: { 'abide-seal': 'refreshed' } }),
    )
    expect(kept.get('https://app.test/health')).toBe('refreshed')
})

// 38.288 — `login` OPENS THE APP'S LOGIN WITH A LOOPBACK RETURN and keeps what comes back to it, or
// gives up naming the clause. THE REVERT: drop `SEALS.set` from `logIn`; nothing is kept.
test('logging in keeps the seal handed back to the loopback return — 38.288', async () => {
    let opened = ''
    let answered: Promise<Response> | undefined
    await logIn(
        'https://app.test/health/',
        (address) => {
            opened = address
            const back = new URL(
                new URL(address).searchParams.get('return') as string,
            )
            back.searchParams.set('seal', 'handed')
            answered = fetch(back)
        },
        undefined,
        answering(account(true)),
    )
    expect(
        opened.startsWith(
            'https://app.test/health/__abide/login/native?return=http%3A%2F%2F127.0.0.1%3A',
        ),
    ).toBe(true)
    expect(kept.get('https://app.test/health')).toBe('handed')
    expect(await (await (answered as Promise<Response>)).text()).toContain(
        'Logged in to https://app.test/health',
    )
    await expect(
        logIn('https://app.test', () => {}, 50, answering(account(true))),
    ).rejects.toThrow('RULEBOOK 38.288')
})

// 38.288 — ONE LOGIN REFUSES WHAT EVERY CALLER OF IT WOULD: an app over http, whose seal would be kept
// and never sent (38.287), and one whose health account offers no login, each before any browser is
// opened — the `login` command's, the Log In item's and `principal.at`'s alike. THE REVERT: drop the
// https check from `logIn`; the http app's login is opened and times out. THE REVERT: drop the
// `offeredBy` check; the app offering none has its login opened and times out.
test('logging in refuses an app over http and one offering no login, opening nothing — 38.288', async () => {
    const opened: string[] = []
    const open = (address: string) => {
        opened.push(address)
    }
    await expect(
        logIn('http://app.test', open, 50, answering(account(true))),
    ).rejects.toThrow('is not https')
    await expect(
        logIn('https://app.test', open, 50, answering(account(false))),
    ).rejects.toThrow('names no login page')
    expect(opened).toEqual([])
})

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

// 38.294 — THE LOGIN ITEM STANDS for an https APP_URL that offers a login. THE REVERT: drop the
// `offered.login` test from `loginLabel`; the app offering no login shows the item.
test('the login item is labelled for an https app that offers a login — 38.294', () => {
    expect(loginLabel('https://app.test/health', OFFERED_UNREAD)).toBe(
        'Log In to app.test…',
    )
    expect(
        loginLabel('https://app.test', { login: false, releases: true }),
    ).toBeUndefined()
    expect(loginLabel('http://app.test', OFFERED_UNREAD)).toBeUndefined()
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

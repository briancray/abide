// 38.287, 38.288 — THE SEAL A COMMAND KEEPS: handed over in the browser, kept under the app's URL, and
// sent to that app over https alone. The keychain is swapped for a map: nothing here touches it.

import { afterEach, expect, test } from 'bun:test'

import {
    healthOf,
    keepRefreshed,
    logIn,
    loginLabel,
    loginOffered,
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
    await logIn('https://app.test/health/', (address) => {
        opened = address
        const back = new URL(
            new URL(address).searchParams.get('return') as string,
        )
        back.searchParams.set('seal', 'handed')
        answered = fetch(back)
    })
    expect(
        opened.startsWith(
            'https://app.test/health/__abide/login/native?return=http%3A%2F%2F127.0.0.1%3A',
        ),
    ).toBe(true)
    expect(kept.get('https://app.test/health')).toBe('handed')
    expect(await (await (answered as Promise<Response>)).text()).toContain(
        'Logged in to https://app.test/health',
    )
    await expect(logIn('https://app.test', () => {}, 50)).rejects.toThrow(
        'RULEBOOK 38.288',
    )
})

/** A stand-in for `fetch` answering every address with `answer`, keeping what it was asked. */
const account = (login: unknown) => () =>
    Response.json({
        version: '1',
        abide: '1',
        startedAt: '',
        build: 'web',
        login,
    })

// 25.7, 38.288 — WHAT A HEALTH ACCOUNT SAYS OF LOGGING IN, and a proxy asking for a login first, or a
// server from before 25.7, is no answer rather than a no. THE REVERT: read a missing `login` as
// `false` in `loginOffered`; the server from before 25.7 reads as a no, and `login` refuses it.
test('the health account says whether the app can be logged in to, and a redirect says nothing — 25.7, 38.288', async () => {
    const asked: string[] = []
    expect(
        await loginOffered(
            'https://app.test/health/',
            answering(account(true), asked),
        ),
    ).toBe(true)
    expect(asked).toEqual(['https://app.test/health/__abide/health'])
    expect(
        await loginOffered('https://app.test', answering(account(false))),
    ).toBe(false)
    expect(
        await loginOffered(
            'https://app.test',
            answering(
                () =>
                    new Response(null, {
                        status: 302,
                        headers: { location: 'https://github.com/login' },
                    }),
            ),
        ),
    ).toBeUndefined()
    expect(
        await loginOffered('https://app.test', answering(account(undefined))),
    ).toBeUndefined()
})

// 38.294 — THE LOGIN ITEM STANDS for an https APP_URL whose health does not say no. THE REVERT: drop
// the `false` test from `loginLabel`; the app naming no login page shows the item.
test('the login item is labelled for an https app that does not say it has no login — 38.294', async () => {
    expect(
        await loginLabel('https://app.test/health', answering(account(true))),
    ).toBe('Log In to app.test…')
    expect(
        await loginLabel('https://app.test', answering(account(false))),
    ).toBeUndefined()
    expect(
        await loginLabel('http://app.test', answering(account(true))),
    ).toBeUndefined()
    expect(
        await loginLabel(undefined, answering(account(true))),
    ).toBeUndefined()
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

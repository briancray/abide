// 38.290, 38.291 — THE SEAL A COMMAND KEEPS: handed over in the browser, kept under the app's URL, and
// sent to that app over https alone. The keychain is swapped for a map: nothing here touches it.

import { afterEach, expect, test } from 'bun:test'

import {
    keepRefreshed,
    sealedHeaders,
    SEALS,
    signIn,
} from '#server/heldSeals.ts'

const kept = new Map<string, string>()
SEALS.get = async (app) => kept.get(app) ?? null
SEALS.set = async (app, seal) => {
    kept.set(app, seal)
}

afterEach(() => kept.clear())

// 38.290 — SENT TO THE APP IT WAS KEPT FOR, OVER HTTPS, and a refreshed one replaces it. THE REVERT:
// drop the https check in `sealedHeaders`; the http app is sent the seal.
test('a kept seal is the bearer of a call to its app over https alone — 38.290', async () => {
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

// 38.291 — `signin` OPENS THE APP'S SIGN-IN WITH A LOOPBACK RETURN and keeps what comes back to it, or
// gives up naming the clause. THE REVERT: drop `SEALS.set` from `signIn`; nothing is kept.
test('signing in keeps the seal handed back to the loopback return — 38.291', async () => {
    let opened = ''
    let answered: Promise<Response> | undefined
    await signIn('https://app.test/health/', (address) => {
        opened = address
        const back = new URL(
            new URL(address).searchParams.get('return') as string,
        )
        back.searchParams.set('seal', 'handed')
        answered = fetch(back)
    })
    expect(
        opened.startsWith(
            'https://app.test/health/__abide/signin/native?return=http%3A%2F%2F127.0.0.1%3A',
        ),
    ).toBe(true)
    expect(kept.get('https://app.test/health')).toBe('handed')
    expect(await (await (answered as Promise<Response>)).text()).toContain(
        'Signed in to https://app.test/health',
    )
    await expect(signIn('https://app.test', () => {}, 50)).rejects.toThrow(
        'RULEBOOK 38.291',
    )
})

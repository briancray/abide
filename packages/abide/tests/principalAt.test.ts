// 26.31-26.36 — `principal.at(url)`: who this Mac app is to another app, as that app resolves the seal
// kept for it. The other app is booted in this process and `fetch` reaches it at `https://web.test`;
// the keychain is a map and the browser a login that answers at once, so nothing here leaves the
// process but the loopback the login listens on.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { config } from '#server/config.ts'
import type { App } from '#server/createApp.ts'
import { LOGIN_BROWSER } from '#server/heldSeals.ts'
import { installServer } from '#server/installServer.ts'
import { settled } from '#server/settled.ts'
import { principal } from '#shared/principal.ts'
import { PRINCIPAL_AT } from '#shared/principalAt.ts'
import { keepLoads } from '#shared/reactive/producer.ts'

import { inMemoryApp } from './inMemoryApp.ts'
import { keptSeals } from './keptSeals.ts'

const WEB = 'https://web.test'
const SECRET = 'principal-at-secret'

installServer()
const { kept, restore } = keptSeals()
const realFetch = globalThis.fetch
const realOpen = LOGIN_BROWSER.open
let web: App
// The Mac build a page of asks its own server, in 26.36.
let mac: App
// Every bearer the web build was sent, in order.
const bearers: (string | null)[] = []

beforeAll(async () => {
    process.env.ABIDE_PRINCIPAL_SECRET = SECRET
    process.env.ABIDE_LOGIN_URL = '/login'
    web = await inMemoryApp({})
    // THE MAC BUILD reads `principal.at`; the app above only answers as the web build (42.24).
    mac = await inMemoryApp({}, [], 'macos')
    process.env.ABIDE_BUILD = 'macos'
    globalThis.fetch = (async (
        input: string | URL | Request,
        init?: RequestInit,
    ) => {
        const asked = new Request(input, init)
        if (!asked.url.startsWith(WEB)) return realFetch(input, init)
        bearers.push(asked.headers.get('authorization'))
        // A TURN OF THE EVENT LOOP, as the network takes one: a read made without end then lets a
        // test's timeout fire, where answering in microtasks alone starves it.
        await Bun.sleep(0)
        return web.fetch(
            new Request(
                `http://127.0.0.1${asked.url.slice(WEB.length)}`,
                asked,
            ),
        )
    }) as typeof fetch
})

afterAll(async () => {
    globalThis.fetch = realFetch
    LOGIN_BROWSER.open = realOpen
    restore()
    delete process.env.ABIDE_BUILD
    delete process.env.ABIDE_LOGIN_URL
    await web.stop()
    await mac.stop()
})

/** A seal of `claims` under the web build's secret, for a week. */
function sealOf(claims: Record<string, unknown>): string {
    const part = (value: unknown) =>
        Buffer.from(JSON.stringify(value)).toString('base64url')
    const now = Math.floor(Date.now() / 1000)
    const signed = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ ...claims, iat: now, exp: now + 7 * 86_400 })}`
    const signature = new Bun.CryptoHasher('sha256', SECRET)
        .update(signed)
        .digest('base64url')
    return `${signed}.${signature}`
}

// 26.31 — THE MEMBERS ARE THE OTHER APP'S DOCUMENT, READ WITH THE SEAL KEPT FOR IT: the claims it
// resolved, though the seal is never opened here. THE REVERT: read the document in `documentAt` with
// a bare `fetch` of `/__abide/principal` rather than `principalDocument.at`; no bearer is sent and
// the members read signed out. THE REVERT: call `readAt` tracked in `documentAt`; the document runs
// again as each read lands, sending another without end, and the test times out.
test('principal.at reads the principal the app at the URL resolves for the kept seal — 26.31', async () => {
    kept.set(WEB, sealOf({ name: 'ada' }))
    const sent = bearers.length
    const at = principal.at(`${WEB}/`)
    expect(await at.authenticated).toBe(true)
    await Bun.sleep(5)
    expect(bearers.length - sent).toBe(1)
    expect((await at.resolved).name).toBe('ada')
    expect(typeof (await at.expiresAt)).toBe('string')
    expect(await at.error).toBeUndefined()
    expect(bearers.at(-1)).toBe(`Bearer ${kept.get(WEB)}`)
    // 26.32 — one app, one object.
    expect(principal.at(WEB)).toBe(at)
    expect(() => principal.at('web.test')).toThrow('RULEBOOK 26.31')
})

// 26.35 — `clear` FORGETS THE SEAL AND `login` KEEPS A NEW ONE, the login every other login is
// (38.288), and each settles with every member reading what the app answers after it. THE REVERT:
// drop the reload from `principalAt`'s `reloaded`; `clear` settles with `authenticated` still true.
// THE REVERT: have `SERVER_PRINCIPAL_AT.clear` keep the seal; the reload reads ada again.
test('clear forgets the seal and login keeps a new one, each read again once done — 26.35', async () => {
    kept.set(WEB, sealOf({ name: 'ada' }))
    const at = principal.at(WEB)
    expect(await at.authenticated).toBe(true)
    await at.clear()
    expect(kept.has(WEB)).toBe(false)
    expect(at.authenticated.get()).toBe(false)
    LOGIN_BROWSER.open = (address) => {
        const back = new URL(
            new URL(address).searchParams.get('return') as string,
        )
        back.searchParams.set('seal', sealOf({ name: 'grace' }))
        void realFetch(back)
    }
    await at.login()
    expect(at.authenticated.get()).toBe(true)
    expect(at.resolved.get().name).toBe('grace')
})

// 26.37 — A LOGIN A CLICK STARTED IS ONE `settled` WAITS ON: the members are busy for the whole of
// it, so a test clicks the button rather than making the login itself. A refused one is waited on
// too, and leaves the document that app answers (26.35). THE REVERT: write the document only once the
// action is done in `principalAt`'s `reloaded`; `busy` reads false right after the click, and with
// that line dropped `settled` resolves while the login is in flight, `authenticated` false.
test('settled waits on a login a click started — 26.37', async () => {
    keepLoads()
    kept.delete(WEB)
    const at = principal.at(WEB)
    await at.clear()
    expect(at.authenticated.get()).toBe(false)
    LOGIN_BROWSER.open = (address) => {
        const back = new URL(
            new URL(address).searchParams.get('return') as string,
        )
        back.searchParams.set('seal', sealOf({ name: 'hedy' }))
        void realFetch(back)
    }
    const button = document.createElement('button')
    button.addEventListener('click', () => void at.login())
    button.click()
    expect(at.authenticated.busy()).toBe(true)
    await settled()
    expect(at.authenticated.busy()).toBe(false)
    expect(at.authenticated.get()).toBe(true)
    expect(at.resolved.get().name).toBe('hedy')
    // A refused logout: rejected, and the document read again once it was.
    const forget = PRINCIPAL_AT.clear
    PRINCIPAL_AT.clear = () => Promise.reject(new Error('refused'))
    try {
        const refused = at.clear()
        expect(at.authenticated.busy()).toBe(true)
        await expect(refused).rejects.toThrow('refused')
        expect(at.authenticated.busy()).toBe(false)
        expect(at.authenticated.get()).toBe(true)
    } finally {
        PRINCIPAL_AT.clear = forget
    }
})

// 26.36 — A PAGE ASKS ITS OWN SERVER: the document at `/__abide/principal/at`, and `clear` beside it,
// each doing what this server's `principal.at` does — the Mac build's, which reads the web one.
// THE REVERT: drop `PRINCIPAL_AT_MOUNTS` from `OWN_HANDLERS`; the document is answered `not found`,
// which reads as no JSON.
test("a page's principal.at is read and cleared through its own server — 26.36", async () => {
    kept.set(WEB, sealOf({ name: 'ada' }))
    const asked = `url=${encodeURIComponent(WEB)}`
    const read = async () =>
        (await (
            await mac.fetch(
                new Request(`http://127.0.0.1/__abide/principal/at?${asked}`),
            )
        ).json()) as { authenticated: boolean; name?: string }
    expect(await read()).toMatchObject({ authenticated: true, name: 'ada' })
    const cleared = await mac.fetch(
        new Request('http://127.0.0.1/__abide/principal/at/clear', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ url: WEB }),
        }),
    )
    expect(cleared.ok).toBe(true)
    expect(await read()).toMatchObject({ authenticated: false })
    // This server's own members were read again with it.
    expect(principal.at(WEB).authenticated.get()).toBe(false)
})

// 26.36 — THE LOG IN ITEM TELLS EACH PAGE, which reads its documents again. THE REVERT: drop the
// listener `heardLogIn` adds; the document is read once.
test('a page reads principal.at again when the window says the Log In item logged in — 26.36', async () => {
    const filled = PRINCIPAL_AT.document
    let reads = 0
    PRINCIPAL_AT.document = (url) => {
        if (url !== 'https://told.test') return filled(url)
        reads += 1
        return { authenticated: reads > 1 }
    }
    try {
        const at = principal.at('https://told.test')
        expect(await at.authenticated).toBe(false)
        window.dispatchEvent(new CustomEvent('abide:principal'))
        await Bun.sleep(0)
        expect(reads).toBe(2)
        expect(at.authenticated.get()).toBe(true)
    } finally {
        PRINCIPAL_AT.document = filled
    }
})

// 26.34 — THE WEB BUILD KEEPS NO SEAL AND HAS NO BROWSER: every member reads the refusal and each
// action is refused. THE REVERT: drop the `build()` check from `appOf`; the web build sends the read,
// which reaches nothing and is answered 503, not 501.
test('principal.at is refused in the web build — 26.34', async () => {
    process.env.ABIDE_BUILD = 'web'
    try {
        const at = principal.at('https://refused.test')
        expect(await at.authenticated).toBe(false)
        const { error } = await at.resolved
        expect(error?.status).toBe(501)
        expect(error?.detail).toContain('RULEBOOK 26.34')
        // 26.23 — and the member itself is read as a value, not thrown: hand `principalOf` the
        // `Failed` itself and this rejects with it.
        expect((await at.error)?.status).toBe(501)
        await expect(at.clear()).rejects.toThrow('RULEBOOK 26.34')
    } finally {
        process.env.ABIDE_BUILD = 'macos'
    }
})

// 26.33 — WITH NO URL IT IS THE WEB BUILD A STAND-IN REACHES, refused as one is: under `bun test`, an
// `ABIDE_URL` off this machine is never read (16.139). THE REVERT: read `ABIDE_URL` as given for no URL
// in `appOf`; the deployed web build is asked, and the error names no clause.
test('principal.at with no URL reaches the web build as a stand-in does, on this machine under a test — 26.33', async () => {
    process.env.ABIDE_URL = 'https://web.invalid'
    config.invalidate()
    try {
        const { error } = await principal.at().resolved
        expect(error?.status).toBe(503)
        expect(error?.detail).toContain('RULEBOOK 16.139')
    } finally {
        delete process.env.ABIDE_URL
        config.invalidate()
    }
})

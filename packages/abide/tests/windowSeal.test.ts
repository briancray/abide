// 38.360, 38.361 — THE NATIVE APP'S COMMANDS CALL AS ITS WINDOW: the seal the window is signed in
// with is kept beside `native.json`'s other fields and sent by a command reaching the server the app
// serves. A real listener and session, with no window: its requests are made here, by its cookie.

import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test'
import { rm, stat } from 'node:fs/promises' // bun exposes no directory removal of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import { principal, rpc } from '#server'
import { NativeSession, rememberedSeal } from '#server/NativeSession.ts'
import { holdWindowCredential, holdWindowSeal } from '#server/nativeWindow.ts'
import { sendTo } from '#server/remote.ts'
import { LISTENING } from '#server/requestScope.ts'
import { reachedNatively } from '#server/runCompiled.ts'
import { withoutTrailingSlash } from '#shared/withoutTrailingSlash.ts'

import { inMemoryApp } from './inMemoryApp.ts'
import { keptSeals } from './keptSeals.ts'

const WINDOW = 'abide-native-credential=window-secret'
const DAY = 86_400_000
const SECRET = 'window-seal-secret'
const saved = process.env.ABIDE_PRINCIPAL_SECRET
const { kept, restore } = keptSeals()
const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
let session: NativeSession
let app: Awaited<ReturnType<typeof inMemoryApp>>
let url = ''

beforeAll(async () => {
    process.env.ABIDE_PRINCIPAL_SECRET = SECRET
    app = await inMemoryApp({
        'signIn.rpc.ts': {
            default: rpc.POST(async ({ name }: { name: string }) => {
                await principal.set({ name })
            }),
        },
        'signOut.rpc.ts': { default: rpc.POST(() => principal.clear()) },
        'whoami.rpc.ts': {
            default: rpc(async () => (await principal.resolved).name ?? null),
        },
    })
    session = await NativeSession.open(directory, async () => app)
    holdWindowCredential('window-secret')
    holdWindowSeal(undefined, (seal) => void session.rememberSeal(seal))
    expect(await session.start({})).toBeUndefined()
    url = withoutTrailingSlash(
        (await reachedNatively(directory)) ?? 'nothing served',
    )
})

afterEach(async () => {
    kept.clear()
    await asWindow('/signOut', undefined, {})
})

afterAll(async () => {
    await session.disconnect()
    holdWindowCredential('')
    holdWindowSeal(undefined, () => {})
    LISTENING.server = undefined
    restore()
    if (saved === undefined) delete process.env.ABIDE_PRINCIPAL_SECRET
    else process.env.ABIDE_PRINCIPAL_SECRET = saved
    await rm(directory, { recursive: true, force: true })
})

/** A request to the app carrying `cookie` and `seal`, a `POST` of `body` where one is given. */
async function asked(
    path: string,
    cookie: string,
    body?: object,
): Promise<string | undefined> {
    const answer = await fetch(`${url}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    await answer.body?.cancel()
    // the seal the answer set, as a browser's jar would hold it
    return new Bun.CookieMap(
        answer.headers.getSetCookie()[0]?.split(';')[0] ?? '',
    ).get('abide-principal') as string | undefined
}

const asWindow = (path: string, seal?: string, body?: object) =>
    asked(
        path,
        seal === undefined ? WINDOW : `${WINDOW}; abide-principal=${seal}`,
        body,
    )

/** `claims` sealed as a sign-in's, with a day of its week left. */
function halfSpent(claims: object): string {
    const part = (value: object) =>
        Buffer.from(JSON.stringify(value)).toString('base64url')
    const exp = Math.floor((Date.now() + DAY) / 1000)
    const signed = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ ...claims, exp })}`
    return `${signed}.${new Bun.CryptoHasher('sha256', SECRET).update(signed).digest('base64url')}`
}

/** Who a command of the executable calls the app as, once what the window did is written. */
async function commandIs(): Promise<unknown> {
    // the write is not the answer's to wait on
    await session.rememberSeal(session.remembered.windowSeal ?? undefined)
    return (await sendTo(url)('/whoami', {})).json()
}

// THE REVERT: drop the `OWN_SERVER` arm of `sealedFetch`; the signed-in command reads null. THE
// REVERT: drop `windowSealed` from `clear`; the command is still `ada` after the sign-out.
test('a command calls as whoever the window is signed in as, and as nobody once it signs out — 38.360, 38.361', async () => {
    expect(await commandIs()).toBeNull()
    const seal = await asWindow('/signIn', undefined, { name: 'ada' })
    expect(await commandIs()).toBe('ada')
    // in place of a login the person made for the same address
    kept.set(url, 'a.lapsed.login')
    expect(await commandIs()).toBe('ada')
    kept.clear()
    await asWindow('/signOut', seal, {})
    expect(await commandIs()).toBeNull()
})

// THE REVERT: drop `noteWindowSeal` from the listener; the window signed in before this launch is
// never read, and the command reads null.
test('a window signed in before this launch is read off its next request — 38.360', async () => {
    const seal = await asWindow('/signIn', undefined, { name: 'ada' })
    holdWindowSeal(undefined, (now) => void session.rememberSeal(now))
    await session.rememberSeal(undefined)
    await asWindow('/whoami', seal)
    expect(await commandIs()).toBe('ada')
    // a lapsed cookie, which the window no longer sends
    await asWindow('/whoami')
    expect(await commandIs()).toBeNull()
})

// THE REVERT: drop the credential check from `windowSealed`; the browser's sign-in replaces the
// window's. THE REVERT: call `noteWindowSeal` in `App.fetch` rather than the listener; the socket
// mux's `GET`, made with its upgrade's cookies, signs the command back in as `ada`.
test('another browser’s sign-in and a replayed upgrade’s cookies change nothing — 38.360', async () => {
    const older = await asWindow('/signIn', undefined, { name: 'ada' })
    await asWindow('/signIn', older, { name: 'grace' })
    await asked('/signIn', '', { name: 'stranger' })
    await app.fetch(
        new Request(`${url}/whoami`, {
            headers: { cookie: `${WINDOW}; abide-principal=${older}` },
        }),
    )
    expect(await commandIs()).toBe('grace')
})

// THE REVERT: drop `renewWindowSeal` from `resolvePrincipal`; the kept seal is the one sent. THE
// REVERT: call `keepRefreshed` whatever was sent; the keychain holds the refreshed seal, which would
// outlast the window's sign-out.
test('a command’s call refreshes the window’s seal where it is kept, and not in the keychain — 38.360, 38.361', async () => {
    const seal = halfSpent({ name: 'ada' })
    holdWindowSeal(seal, (now) => void session.rememberSeal(now))
    await session.rememberSeal(seal)
    expect(await commandIs()).toBe('ada')
    expect(await commandIs()).toBe('ada')
    const refreshed = await rememberedSeal(directory)
    expect(refreshed).toBeString()
    expect(refreshed).not.toBe(seal)
    expect(kept.size).toBe(0)
})

// THE REVERT: drop `OWNER_ONLY` from `NativeSession.remember`; the mode reads 644.
test('the seal is kept in a file its user alone reads — 38.360', async () => {
    await session.rememberSeal(undefined)
    expect(
        ((await stat(`${directory}/native.json`)).mode & 0o777).toString(8),
    ).toBe('600')
})

// THE REVERT: write without waiting for the last write in `NativeSession.remember`; the larger write
// may land after the smaller one and the signed-out window's seal stays.
test('a sign-out written straight after a sign-in is what stays — 38.360', async () => {
    // large enough that the write begun first would end last
    const signedIn = session.rememberSeal('x'.repeat(20_000_000))
    await Promise.all([signedIn, session.rememberSeal(undefined)])
    expect(await rememberedSeal(directory)).toBeUndefined()
})

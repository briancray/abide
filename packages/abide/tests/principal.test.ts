// SECTION 26 — THE PRINCIPAL, over a served app (spawned, for `serve.test.ts`'s reason).

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { rpcFiles, serveApp, startApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const HANDLERS = `import { principal, rpc } from '@abide/abide/server'
import { RESOLVED } from '#src/lib/RESOLVED.server.ts'

export const signIn = rpc.POST(async ({ name }: { name: string }) => {
    await principal.set({ name, ticket: 'sealed' })
    return principal.authenticated.get()
})

export const whoami = rpc(async () => ({
    authenticated: await principal.authenticated,
    resolved: await principal.resolved,
    caller: principal.caller.get(),
}))

export const signOut = rpc.POST(() => {
    principal.clear()
    return principal.authenticated.get()
})

export const resolutions = rpc(() => RESOLVED.count)
`

// How many times `onPrincipal` ran, in the server's process.
const RESOLVED = `export const RESOLVED = { count: 0 }
`

const PAGE = `<script>
import { principal } from '@abide/abide'
</script>

<main>{principal.authenticated ? 'in' : 'out'}</main>`

let app = ''
let base = ''
let stop = (): void => {}
const RPC = '/session'

beforeAll(async () => {
    process.env.ABIDE_PRINCIPAL_SECRET = 'new-secret,old-secret'
    ;({ app, base, stop } = await serveApp({
        'index.abide': PAGE,
        ...rpcFiles('session', HANDLERS),
        'lib/RESOLVED.server.ts': RESOLVED,
        // 26.4 — an app answer that tries to claim the baseline's fields.
        'layout.abide': `<script server>
import { onPrincipal } from '@abide/abide/server'\nimport { RESOLVED } from '#src/lib/RESOLVED.server.ts'\n\nonPrincipal((claims) => {\n    RESOLVED.count += 1\n    return { name: (claims as { name: string }).name, role: 'admin', authenticated: 'spoofed' }\n})\n</script>
`,
    }))
})

afterAll(() => {
    stop()
    removeTemporaryModules()
})

function cookieFrom(answer: Response, name: string): string | undefined {
    for (const line of answer.headers.getSetCookie())
        if (line.startsWith(`${name}=`)) return line.slice(0, line.indexOf(';'))
    return undefined
}

async function signedIn(): Promise<{ principal: string; caller: string }> {
    const first = await Bun.fetch(`${base}${RPC}/whoami`)
    const caller = cookieFrom(first, 'abide-caller') as string
    const answer = await Bun.fetch(`${base}${RPC}/signIn`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: caller },
        body: '{"name":"ada"}',
    })
    expect(await answer.json()).toBe(true)
    const line = answer.headers
        .getSetCookie()
        .find((each) => each.startsWith('abide-principal=')) as string
    // 26.12.
    expect(line).toContain('HttpOnly')
    expect(line).toContain('SameSite=Lax')
    return { principal: line.slice(0, line.indexOf(';')), caller }
}

// 26.10 — an anonymous visitor is a document, never null.
test('an anonymous caller is authenticated false — 26.10', async () => {
    const answer = await Bun.fetch(`${base}/__abide/principal`)
    expect(answer.headers.get('cache-control')).toBe('private, no-store')
    expect(await answer.json()).toEqual({ authenticated: false })
})

// 26.4, 26.6, 26.8 — SIGNED IN, the app's resolver over the claims and the baseline over both, with
// the caller the browser already had. THE REVERT: spread the baseline before the resolved fields in
// `documentOf`; `authenticated` reads "spoofed". 26.26 — the claim the resolver left out is not
// there: spread the claims under the resolved fields, and `ticket` reads "sealed".
test('set authenticates, the baseline wins, and the caller survives — 26.4, 26.6', async () => {
    const { principal, caller } = await signedIn()
    const answer = await Bun.fetch(`${base}${RPC}/whoami`, {
        headers: { cookie: `${principal}; ${caller}` },
    })
    const body = (await answer.json()) as {
        authenticated: boolean
        resolved: Record<string, unknown>
        caller: string
    }
    expect(body.authenticated).toBe(true)
    expect(body.resolved.name).toBe('ada')
    expect(body.resolved.role).toBe('admin')
    expect(body.resolved.authenticated).toBe(true)
    expect(body.resolved.ticket).toBeUndefined()
    expect(`abide-caller=${body.caller}`).toBe(caller)
})

// 26.11 — THE SEAL IS A STANDARD JWT: three parts, an HS256 header, the claims as the payload's own
// members beside \`exp\` in seconds, and a signature any HMAC over the secret reproduces — so another
// service holding the secret verifies it with no abide in it. THE REVERT: seal the claims under one
// private member as before; \`name\` is not a member of the payload.
test('the seal is an HS256 JWT another service can verify — 26.11', async () => {
    const { principal } = await signedIn()
    const token = principal.slice('abide-principal='.length)
    const [header, payload, signature] = token.split('.') as [
        string,
        string,
        string,
    ]
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({
        alg: 'HS256',
        typ: 'JWT',
    })
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString())
    expect(claims.name).toBe('ada')
    expect(claims.exp).toBeGreaterThan(Date.now() / 1000)
    expect(claims.exp).toBeLessThan(Date.now() / 1000 + 8 * 24 * 60 * 60)
    const expected = new Bun.CryptoHasher('sha256', 'new-secret')
        .update(`${header}.${payload}`)
        .digest('base64url')
    expect(signature).toBe(expected)
})

// 26.13 — A TAMPERED SEAL IS AN ANONYMOUS CALLER, not an error: a payload signed by nobody, a token
// naming \`alg: none\`, one cut short and one that will not decode. THE REVERT: skip the signature
// check in \`unseal\`; the forged claims are served as authenticated.
test('a seal with a bad signature reads as anonymous — 26.13', async () => {
    const { principal } = await signedIn()
    const [header, , signature] = principal
        .slice('abide-principal='.length)
        .split('.')
    const encode = (value: unknown): string =>
        Buffer.from(JSON.stringify(value)).toString('base64url')
    const forged = encode({
        name: 'mallory',
        exp: Math.floor(Date.now() / 1000) + 60,
    })
    for (const cookie of [
        `abide-principal=${header}.${forged}.${signature}`,
        `abide-principal=${encode({ alg: 'none', typ: 'JWT' })}.${forged}.`,
        `abide-principal=${header}.${forged}`,
        'abide-principal=%%%',
    ]) {
        const answer = await Bun.fetch(`${base}/__abide/principal`, {
            headers: { cookie },
        })
        expect(await answer.json()).toEqual({ authenticated: false })
    }
})

// 26.7, 26.9 — CLEAR SIGNS OUT FOR THE REST OF THIS REQUEST AND THE NEXT, and rotates the caller.
test('clear signs out now and next time, and rotates the caller — 26.7, 26.9', async () => {
    const { principal, caller } = await signedIn()
    const answer = await Bun.fetch(`${base}${RPC}/signOut`, {
        method: 'POST',
        headers: { cookie: `${principal}; ${caller}` },
    })
    expect(await answer.json()).toBe(false)
    const lines = answer.headers.getSetCookie()
    expect(
        lines.some(
            (line) =>
                line.startsWith('abide-principal=;') &&
                line.includes('Expires='),
        ),
    ).toBe(true)
    const rotated = cookieFrom(answer, 'abide-caller')
    expect(rotated).toBeDefined()
    expect(rotated).not.toBe(caller)
})

// 26.17, 41.5, 41.13, 41.20 — A PAGE THAT READ THE PRINCIPAL SEEDS IT as it seeds any handler: the head
// starts the browser's request for it, and that request is answered from the render's resolution
// rather than by resolving again. Counted as `onPrincipal` runs, because a second resolution answers
// the same document. THE REVERT: `PRINCIPAL.document = resolvePrincipal` in `#server/principal.ts`;
// the head starts nothing, the answer is `Direct`, and `onPrincipal` runs 2 times where 1 is due.
test("a page's read of the principal is seeded, and the browser's read is answered from it — 26.17", async () => {
    const { principal, caller } = await signedIn()
    const cookie = `${principal}; ${caller}`
    const count = async (): Promise<number> =>
        (await (await Bun.fetch(`${base}${RPC}/resolutions`)).json()) as number
    const before = await count()
    const page = await Bun.fetch(`${base}/`, { headers: { cookie } })
    const html = await page.text()
    expect(html).toContain('"/__abide/principal"')
    const answer = await Bun.fetch(`${base}/__abide/principal`, {
        headers: { cookie },
    })
    expect(answer.headers.get('server-timing')).toStartWith('Seeded;')
    expect(await answer.json()).toMatchObject({
        authenticated: true,
        name: 'ada',
    })
    expect((await count()) - before).toBe(1)
})

// 41.29 — A PAGE A SCRIPT FETCHED SEEDS NOTHING: no page hydrates from it, and its entry would answer
// this caller's next read of the principal with what the render resolved — a service worker saving
// the page, then a sign-in, read back as signed out. THE REVERT: seed every render in
// `answerRequest`; the read is `Seeded` where `Direct` is due.
test('a page fetched by a script leaves no seed for the next read — 41.29', async () => {
    const { principal, caller } = await signedIn()
    const cookie = `${principal}; ${caller}`
    await (
        await Bun.fetch(`${base}/`, {
            headers: { cookie, 'sec-fetch-dest': 'empty' },
        })
    ).text()
    const answer = await Bun.fetch(`${base}/__abide/principal`, {
        headers: { cookie },
    })
    expect(answer.headers.get('server-timing')).toStartWith('Direct;')
})

// 35.19 — A PAGE ASKED FOR AS AN IMAGE IS NOT SET UP: Safari asks every site for `/favicon.ico` with
// this caller's cookie, and a `[param]` page answering it ran every handler its setup calls. Nor is a
// caller minted for one that carries none. THE REVERT: drop the `PAGE_DESTINATIONS` test from
// `answerMatched`; the image is answered 200, `onPrincipal` runs once for it, and the cookie-less
// one is handed a caller.
test('a page asked for as an image is refused before its setup runs — 35.19', async () => {
    const { principal, caller } = await signedIn()
    const count = async (): Promise<number> =>
        (await (await Bun.fetch(`${base}${RPC}/resolutions`)).json()) as number
    const before = await count()
    const image = await Bun.fetch(`${base}/`, {
        headers: {
            cookie: `${principal}; ${caller}`,
            'sec-fetch-dest': 'image',
        },
    })
    expect(image.status).toBe(404)
    expect(await image.text()).toBe('')
    expect(image.headers.get('cache-control')).toBe('private, no-store')
    expect((await count()) - before).toBe(0)
    const anonymous = await Bun.fetch(`${base}/`, {
        headers: { 'sec-fetch-dest': 'image' },
    })
    await anonymous.text()
    expect(anonymous.headers.get('set-cookie')).toBeNull()
})

// 41.30 — A PAGE THE WORKER KEEPS CARRIES ITS EARLY CALLS, which a later open of it starts, and still
// seeds nothing (41.29). THE REVERT: leave `callsOnly` out of `answerRequest`; the kept page carries
// no early call, and opened later it hydrates before its data has landed.
test('a page fetched to be kept carries its early calls and seeds nothing — 41.30, 41.29', async () => {
    const { principal, caller } = await signedIn()
    const cookie = `${principal}; ${caller}`
    const page = (headers: Record<string, string>) =>
        Bun.fetch(`${base}/`, { headers: { cookie, ...headers } }).then(
            (answer) => answer.text(),
        )
    const fetched = await page({ 'sec-fetch-dest': 'empty' })
    const kept = await page({ 'sec-fetch-dest': 'empty', 'abide-keep': '1' })
    expect(fetched).not.toContain('"GET /__abide/principal ')
    expect(kept).toContain('"GET /__abide/principal ')
    const answer = await Bun.fetch(`${base}/__abide/principal`, {
        headers: { cookie },
    })
    expect(answer.headers.get('server-timing')).toStartWith('Direct;')
})

// A SIGN-IN OR SIGN-OUT A HANDLER ANSWERED SAYS SO, in a header a browser's `fetch` can read — the
// principal cookie is `HttpOnly` and `set-cookie` is withheld from script, so nothing else on the
// answer tells the page its `principal` moved. A read of the principal says nothing. THE REVERT:
// drop the two `PRINCIPAL_HEADER` writes in `#server/principal.ts`; both answers carry `null`.
test('an answer whose handler signed the caller in or out says so — principal refresh', async () => {
    const { principal, caller } = await signedIn()
    const cookie = `${principal}; ${caller}`
    const signIn = await Bun.fetch(`${base}${RPC}/signIn`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: '{"name":"grace"}',
    })
    expect(signIn.headers.get('abide-principal')).toBe('set')
    const read = await Bun.fetch(`${base}${RPC}/whoami`, {
        headers: { cookie },
    })
    expect(read.headers.get('abide-principal')).toBeNull()
    const signOut = await Bun.fetch(`${base}${RPC}/signOut`, {
        method: 'POST',
        headers: { cookie },
    })
    expect(signOut.headers.get('abide-principal')).toBe('clear')
})

// 21.24 — AND THE BROWSER'S OWN CACHE DROPS WHAT IT KEPT for the caller before, which a page kept
// under 21.22 would otherwise hand the next one; a read drops nothing, and nor does a sign-in where
// no worker keeps anything — the cache then holds only the build's immutable files. THE REVERT: drop
// the `offline &&` from `stamp` in `#server/createApp.ts`; the off arm reads `"cache"` twice.
test('a sign-in and a sign-out clear the browser cache where pages are kept offline, a read does not — 21.24', async () => {
    const { principal, caller } = await signedIn()
    const cookie = `${principal}; ${caller}`
    const on = await startApp(app, { ...process.env, ABIDE_OFFLINE: '1' })
    const said: string[] = []
    try {
        for (const [setting, at] of [
            ['on', on.base],
            ['off', base],
        ] as const)
            for (const [name, method] of [
                ['signIn', 'POST'],
                ['whoami', 'GET'],
                ['signOut', 'POST'],
            ] as const) {
                const answer = await Bun.fetch(`${at}${RPC}/${name}`, {
                    method,
                    headers: { 'content-type': 'application/json', cookie },
                    ...(method === 'POST' ? { body: '{"name":"grace"}' } : {}),
                })
                said.push(
                    `${setting} ${name}: ${answer.headers.get('clear-site-data')}`,
                )
            }
    } finally {
        on.stop()
    }
    expect(said).toEqual([
        'on signIn: "cache"',
        'on whoami: null',
        'on signOut: "cache"',
        'off signIn: null',
        'off whoami: null',
        'off signOut: null',
    ])
})

/** A seal of `claims` under the served app's signing secret, lapsing in `lapsesIn` milliseconds. */
function sealOf(claims: Record<string, unknown>, lapsesIn: number): string {
    const part = (value: unknown) =>
        Buffer.from(JSON.stringify(value)).toString('base64url')
    const now = Date.now()
    const signed = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({
        ...claims,
        iat: Math.floor(now / 1000),
        exp: Math.floor((now + lapsesIn) / 1000),
    })}`
    const signature = new Bun.CryptoHasher('sha256', 'new-secret')
        .update(signed)
        .digest('base64url')
    return `${signed}.${signature}`
}

const DAY = 24 * 60 * 60 * 1000

// 26.28 — A SEAL CARRIED AS A BEARER SIGNS ITS CALLER IN as the cookie would, and where a request
// carries both, the cookie is read. THE REVERT: read the cookie alone in `openedSeal`; the bearer's
// caller is anonymous.
test('a seal carried as a bearer signs in, and a cookie beside it wins — 26.28', async () => {
    const whoami = async (headers: Record<string, string>) =>
        (await (
            await Bun.fetch(`${base}${RPC}/whoami`, { headers })
        ).json()) as {
            authenticated: boolean
            resolved: { name?: string } | undefined
        }
    const bearer = await whoami({
        authorization: `Bearer ${sealOf({ name: 'bob' }, 6 * DAY)}`,
    })
    expect(bearer.authenticated).toBe(true)
    expect(bearer.resolved?.name).toBe('bob')
    const { principal } = await signedIn()
    const both = await whoami({
        cookie: principal,
        authorization: `Bearer ${sealOf({ name: 'bob' }, 6 * DAY)}`,
    })
    expect(both.resolved?.name).toBe('ada')
    const other = await whoami({ authorization: 'Bearer not-a-seal' })
    expect(other.authenticated).toBe(false)
})

// 26.29 — A BEARER'S SEAL, HALF SPENT, IS REFRESHED IN A HEADER and never as a cookie. THE REVERT:
// `writeSeal` whatever carried it; the answer sets the principal cookie and carries no header.
test('a half-spent bearer seal is refreshed in a header, not a cookie — 26.29', async () => {
    const answer = await Bun.fetch(`${base}${RPC}/whoami`, {
        headers: { authorization: `Bearer ${sealOf({ name: 'bob' }, DAY)}` },
    })
    expect(answer.status).toBe(200)
    expect(cookieFrom(answer, 'abide-principal')).toBeUndefined()
    const refreshed = answer.headers.get('abide-seal') as string
    const claims = JSON.parse(
        Buffer.from(refreshed.split('.')[1] as string, 'base64url').toString(),
    )
    expect(claims.name).toBe('bob')
    expect(claims.exp * 1000).toBeGreaterThan(Date.now() + 6 * DAY)
})

// 26.30, 26.43, 26.45 — A BROWSER SIGNED IN APPROVES A DEVICE LOGIN, and the seal goes to the one
// holding the device code alone, in the answer to its own ask — never to the browser, never in a URL.
// THE REVERT: answer the seal from `decided` rather than keeping it for the poll; the approving
// browser is handed it. THE REVERT: drop the `handedSeal` test from `decided`; an anonymous caller
// approves.
test('a device login approved in a signed-in browser answers the seal to its own poll alone — 26.30, 26.43, 26.45', async () => {
    const { principal } = await signedIn()
    const posted = (path: string, body: unknown, cookie?: string) =>
        Bun.fetch(`${base}/__abide/device/${path}`, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                origin: base,
                ...(cookie === undefined ? {} : { cookie }),
            },
            body: JSON.stringify(body),
        })
    const started = (await (
        await posted('code', { name: 'a laptop' })
    ).json()) as {
        deviceCode: string
        userCode: string
    }
    expect(started.userCode).toMatch(
        /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/,
    )
    expect((await posted('approve', { code: started.userCode })).status).toBe(
        401,
    )
    expect(
        await (
            await posted('token', { deviceCode: started.deviceCode })
        ).json(),
    ).toEqual({
        state: 'pending',
    })
    // 26.30 — case, spaces and hyphens aside.
    const approval = await posted(
        'approve',
        { code: ` ${started.userCode.toLowerCase().replace('-', ' ')}` },
        principal,
    )
    expect(approval.status).toBe(200)
    expect(JSON.stringify(await approval.json())).not.toContain('seal')
    const polled = (await (
        await posted('token', { deviceCode: started.deviceCode })
    ).json()) as {
        state: string
        seal: string
    }
    expect(polled.state).toBe('approved')
    const signedInWith = (await (
        await Bun.fetch(`${base}${RPC}/whoami`, {
            headers: { authorization: `Bearer ${polled.seal}` },
        })
    ).json()) as { resolved: { name?: string } }
    expect(signedInWith.resolved.name).toBe('ada')
    // ENDED BY ITS ANSWER: the code answers no second seal.
    expect(
        await (
            await posted('token', { deviceCode: started.deviceCode })
        ).json(),
    ).toEqual({ state: 'ended' })
})

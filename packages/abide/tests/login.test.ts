// 26.51-26.60 — SIGNING IN THROUGH ANOTHER SERVICE, served: an app with an OpenID Connect provider, one
// that posts its answer back, and an OAuth one, each a server of this file's own. The provider signs
// whatever a case hands it for a code, so a forged token is one line.

import { afterAll, beforeAll, expect, setSystemTime, test } from 'bun:test'

import { serveApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const RSA = {
    name: 'RSASSA-PKCS1-v1_5',
    hash: 'SHA-256',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
}

const base64url = (bytes: Uint8Array) =>
    bytes.toBase64({ alphabet: 'base64url', omitPadding: true })
const part = (value: unknown) =>
    base64url(new TextEncoder().encode(JSON.stringify(value)))

type Grant = {
    claims?: Record<string, unknown>
    header?: Record<string, unknown>
    /** Signs with a key the provider never published. */
    foreign?: boolean
}

let keys: CryptoKeyPair
let foreignKeys: CryptoKeyPair
let kid = 'key-1'
const GRANTS = new Map<string, Grant>()
/** What the token endpoint was last sent. */
let exchange: { authorization: string | null; form: URLSearchParams }
let keyReads = 0
/** Whether what the provider publishes is answered, and how often it was not. */
let publishing = true
let refusedReads = 0

async function idToken(grant: Grant): Promise<string> {
    const now = Math.floor(Date.now() / 1000)
    const signed = [
        part({ alg: 'RS256', kid, ...grant.header }),
        part({
            iss: provider.url.origin,
            aud: 'client-1',
            sub: 'person-1',
            iat: now,
            exp: now + 60,
            ...grant.claims,
        }),
    ].join('.')
    const signature = await crypto.subtle.sign(
        RSA.name,
        (grant.foreign ? foreignKeys : keys).privateKey,
        new TextEncoder().encode(signed),
    )
    return `${signed}.${base64url(new Uint8Array(signature))}`
}

const provider = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
        const { origin, pathname } = new URL(request.url)
        if (!publishing && /^\/(\.well-known|keys)/.test(pathname)) {
            refusedReads++
            return new Response('down', { status: 503 })
        }
        if (pathname.endsWith('/.well-known/openid-configuration'))
            return Response.json({
                issuer: origin,
                authorization_endpoint: `${origin}/authorize?tenant=1`,
                token_endpoint: `${origin}/token`,
                jwks_uri: `${origin}/keys`,
            })
        if (pathname === '/keys') {
            keyReads++
            const jwk = await crypto.subtle.exportKey('jwk', keys.publicKey)
            return Response.json({ keys: [{ ...jwk, kid, use: 'sig' }] })
        }
        if (pathname === '/user')
            return Response.json({
                id:
                    request.headers.get('authorization') === 'Bearer access-1'
                        ? 7
                        : undefined,
            })
        exchange = {
            authorization: request.headers.get('authorization'),
            form: new URLSearchParams(await request.text()),
        }
        const grant = GRANTS.get(exchange.form.get('code') ?? '')
        if (grant === undefined)
            return Response.json({ error: 'invalid_grant' }, { status: 400 })
        return Response.json({
            access_token: 'access-1',
            token_type: 'Bearer',
            id_token: await idToken(grant),
        })
    },
})

const LOGINS = `import { login } from '@abide/abide/server'

const issuer = process.env.ISSUER ?? ''

export const OIDC = login.oidc({
    issuer,
    clientId: 'client-1',
    clientSecret: () => 'secret:1',
    redirectUri: '/finish',
    scopes: ['email'],
    parameters: { prompt: 'select_account', state: 'never sent' },
})
export const POSTED = login.oidc({
    issuer,
    clientId: 'client-1',
    redirectUri: '/finishPosted',
    responseMode: 'form_post',
})
export const OAUTH = login.oauth({
    authorize: issuer + '/authorize',
    token: issuer + '/token',
    clientId: 'client-1',
    clientSecret: 'secret-1',
    tokenEndpointAuthMethod: 'client_secret_post',
    redirectUri: '/finishOauth',
    identify: async (token) => {
        const answer = await fetch(issuer + '/user', { headers: { authorization: 'Bearer ' + token } })
        return { sub: String((await answer.json()).id) }
    },
})
`

const starts = (name: string) => `import { rpc } from '@abide/abide/server'
import { ${name} } from './lib/LOGINS.ts'

export default rpc(({ returnTo }: { returnTo?: string }) => ${name}.start({ returnTo }))
`

const finishes = (
    name: string,
    method = '',
) => `import { principal } from '@abide/abide'
import { login, type LoginAnswer, response, rpc } from '@abide/abide/server'
import { ${name} } from './lib/LOGINS.ts'

export default rpc${method}(async (answer: LoginAnswer) => {
    try {
        const { claims, returnTo } = await ${name}.finish(answer)
        await principal.set(claims)
        return response.redirect(returnTo, 303)
    } catch (error) {
        if (login.isError(error, 'LoginRefused')) response().headers.set('x-reason', error.data.reason)
        throw error
    }
}${method === '' ? '' : ", { crossOrigin: [process.env.ISSUER ?? ''] }"})
`

let base = ''
let stop = (): void => {}

beforeAll(async () => {
    ;[keys, foreignKeys] = await Promise.all([
        crypto.subtle.generateKey(RSA, true, ['sign', 'verify']),
        crypto.subtle.generateKey(RSA, true, ['sign', 'verify']),
    ])
    ;({ base, stop } = await serveApp(
        {
            'index.abide': '<main>home</main>',
            'lib/LOGINS.ts': LOGINS,
            'start.rpc.ts': starts('OIDC'),
            'finish.rpc.ts': finishes('OIDC'),
            'startPosted.rpc.ts': starts('POSTED'),
            'finishPosted.rpc.ts': finishes('POSTED', '.POST'),
            'startOauth.rpc.ts': starts('OAUTH'),
            'finishOauth.rpc.ts': finishes('OAUTH'),
        },
        {
            ...process.env,
            ISSUER: provider.url.origin,
            ABIDE_PRINCIPAL_SECRET: 'login-secret',
        },
    ))
})

afterAll(() => {
    stop()
    provider.stop(true)
    removeTemporaryModules()
})

/** The cookies `answer` sets, as the browser sends them back. */
const cookiesOf = (answer: Response) =>
    answer.headers
        .getSetCookie()
        .map((cookie) => cookie.split(';')[0])
        .join('; ')

async function begun(path = 'start', returnTo?: string) {
    const query =
        returnTo === undefined ? '' : `?${new URLSearchParams({ returnTo })}`
    const answer = await fetch(`${base}/${path}${query}`, {
        redirect: 'manual',
    })
    const location = answer.headers.get('location')
    const asked =
        location === null
            ? new URLSearchParams()
            : new URL(location).searchParams
    return { answer, location, asked, cookie: cookiesOf(answer) }
}

/** The browser sent back with `answer`, holding `cookie`. */
const finished = (
    cookie: string,
    answer: Record<string, string>,
    path = 'finish',
) =>
    fetch(`${base}/${path}?${new URLSearchParams(answer)}`, {
        redirect: 'manual',
        headers: { cookie },
    })

let codes = 0
/** A whole login, the provider granting `grant`: what the app answers its last leg. */
async function loggedIn(grant: Grant = {}, more: Record<string, string> = {}) {
    const { asked, cookie } = await begun()
    const code = `code-${++codes}`
    GRANTS.set(code, {
        ...grant,
        claims: { nonce: asked.get('nonce'), ...grant.claims },
    })
    return finished(cookie, { code, state: asked.get('state') ?? '', ...more })
}

const principalOf = async (answer: Response) =>
    (await (
        await fetch(`${base}/__abide/principal`, {
            headers: { cookie: cookiesOf(answer) },
        })
    ).json()) as Record<string, unknown>

// THE REVERT: spread `options.parameters` after abide's own, and `state` reads `never sent`.
test('start sends the browser to the provider with a state, a nonce and an S256 challenge — 26.51, 26.52', async () => {
    const { answer, location, asked } = await begun()
    expect(answer.status).toBe(302)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(location).toStartWith(`${provider.url.origin}/authorize?tenant=1&`)
    expect(asked.get('response_type')).toBe('code')
    expect(asked.get('client_id')).toBe('client-1')
    expect(asked.get('redirect_uri')).toBe(`${base}/finish`)
    expect(asked.get('scope')).toBe('openid email')
    expect(asked.get('prompt')).toBe('select_account')
    expect(asked.get('code_challenge_method')).toBe('S256')
    expect(asked.get('state')).toHaveLength(43)
    expect(asked.get('nonce')).toHaveLength(43)
    const [cookie] = answer.headers.getSetCookie()
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
})

test('finish exchanges the code with the verifier and answers the claims — 26.55', async () => {
    const { asked, cookie } = await begun('start', '/notes?page=2')
    GRANTS.set('code-whole', {
        claims: {
            nonce: asked.get('nonce'),
            email: 'person@example.com',
            email_verified: 'false',
        },
    })
    const answer = await finished(cookie, {
        code: 'code-whole',
        state: asked.get('state') ?? '',
        // What Google sends beside them, which no type here names.
        scope: 'openid email',
        authuser: '0',
        prompt: 'consent',
    })
    expect(answer.status).toBe(303)
    expect(answer.headers.get('location')).toBe(`${base}/notes?page=2`)
    // RFC 6749 2.3.1 — the halves form-encoded before the pair is.
    expect(exchange.authorization).toBe(`Basic ${btoa('client-1:secret%3A1')}`)
    const verifier = exchange.form.get('code_verifier') ?? ''
    const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(verifier),
    )
    expect(base64url(new Uint8Array(digest))).toBe(
        asked.get('code_challenge') ?? '',
    )
    const person = await principalOf(answer)
    expect(person.sub).toBe('person-1')
    expect(person.email_verified).toBe(false)
})

// THE REVERT: drop the state comparison in `finish`, and the first is signed in at 303.
test('an answer to no login this browser began is stale — 26.53', async () => {
    const { asked, cookie } = await begun()
    GRANTS.set('code-stale', { claims: { nonce: asked.get('nonce') } })
    const state = asked.get('state') ?? ''
    for (const [held, answer] of [
        [cookie, { code: 'code-stale', state: 'another' }],
        [cookie, { code: 'code-stale' }],
        // The part of the state that names the cookie, and not the rest.
        [
            cookie,
            { code: 'code-stale', state: state.slice(0, 12).padEnd(43, 'x') },
        ],
        ['', { code: 'code-stale', state }],
        // A principal's seal is no pending login, though the same secret signed both.
        [
            cookie.replace(
                /=.*/,
                `=${cookiesOf(await loggedIn())
                    .split('=')
                    .at(-1)}`,
            ),
            { code: 'code-stale', state },
        ],
        ['', { error: 'access_denied', state }],
    ] as const) {
        const refused = await finished(held, answer)
        expect(refused.status).toBe(401)
        expect(refused.headers.get('x-reason')).toBe('stale')
    }
    // Another login's cookie: the one that posts its answer.
    const posted = await begun('startPosted')
    const crossed = await finished(posted.cookie, {
        code: 'code-stale',
        state: posted.asked.get('state') ?? '',
    })
    expect(crossed.headers.get('x-reason')).toBe('stale')
})

// THE REVERT: name every login's cookie alike, and the first tab's is stale.
test('two logins begun in one browser both finish, and six forget the first — 26.69', async () => {
    const jar = new Map<string, string>()
    const keep = (answer: Response) => {
        for (const cookie of new Bun.CookieMap(cookiesOf(answer)))
            if (cookie[1] === '') jar.delete(cookie[0])
            else jar.set(cookie[0], cookie[1])
    }
    const held = () =>
        [...jar].map(([name, value]) => `${name}=${value}`).join('; ')
    const begin = async () => {
        const answer = await fetch(`${base}/start`, {
            redirect: 'manual',
            headers: { cookie: held() },
        })
        keep(answer)
        const { searchParams } = new URL(answer.headers.get('location') ?? '')
        const code = `code-${++codes}`
        GRANTS.set(code, { claims: { nonce: searchParams.get('nonce') } })
        return { code, state: searchParams.get('state') ?? '' }
    }
    const first = await begin()
    const second = await begin()
    expect((await finished(held(), first)).status).toBe(303)
    expect((await finished(held(), second)).status).toBe(303)
    const third = await begin()
    for (let more = 0; more < 3; more++) await begin()
    const pending = [...jar.keys()].filter((name) =>
        name.startsWith('abide-login-'),
    )
    expect(pending).toHaveLength(5)
    expect((await finished(held(), first)).headers.get('x-reason')).toBe(
        'stale',
    )
    expect((await finished(held(), third)).status).toBe(303)
})

test("a pending login's cookie signs nobody in — 26.52", async () => {
    const { cookie } = await begun()
    const seal = cookie.split('=').at(-1)
    const answer = await fetch(`${base}/__abide/principal`, {
        headers: { authorization: `Bearer ${seal}` },
    })
    expect(
        ((await answer.json()) as { authenticated: boolean }).authenticated,
    ).toBe(false)
})

// THE REVERT: keep `returnTo` as written, and `//evil.test` is where the browser is sent.
test('a login returns to an address of the app alone — 26.54', async () => {
    for (const returnTo of [
        'https://evil.test/',
        '//evil.test',
        '/\\evil.test',
        'javascript:alert(1)',
    ]) {
        const { answer } = await begun('start', returnTo)
        expect(answer.status).toBe(400)
    }
    // Two slashes INSIDE the app's own URL are a path of it, and stay one.
    const { asked, cookie } = await begun('start', `${base}//evil.test`)
    GRANTS.set('code-back', { claims: { nonce: asked.get('nonce') } })
    const answer = await finished(cookie, {
        code: 'code-back',
        state: asked.get('state') ?? '',
    })
    expect(answer.headers.get('location')).toBe(`${base}//evil.test`)
})

// THE REVERT: skip `verifiedIdToken`'s check a row names, and that row answers 303.
test('an id_token that does not verify signs nobody in — 26.55', async () => {
    const lapsed = Math.floor(Date.now() / 1000) - 120
    const forged: Record<string, Grant> = {
        'another key': { foreign: true },
        'no algorithm': { header: { alg: 'none' } },
        'a shared secret': { header: { alg: 'HS256' } },
        'a critical header': { header: { crit: ['b64'] } },
        'another issuer': { claims: { iss: 'https://evil.test' } },
        'another audience': { claims: { aud: 'client-2' } },
        'several audiences and no party': {
            claims: { aud: ['client-1', 'client-2'] },
        },
        'another party': { claims: { azp: 'client-2' } },
        lapsed: { claims: { exp: lapsed } },
        'no expiry': { claims: { exp: undefined } },
        'not yet standing': { claims: { nbf: lapsed + 600 } },
        'another nonce': { claims: { nonce: 'another' } },
        'no sub': { claims: { sub: '' } },
    }
    const answered: Record<string, unknown> = {}
    for (const [name, grant] of Object.entries(forged)) {
        const answer = await loggedIn(grant)
        answered[name] = [answer.status, answer.headers.get('x-reason')]
    }
    expect(answered).toEqual(
        Object.fromEntries(
            Object.keys(forged).map((name) => [name, [401, 'failed']]),
        ),
    )
    // A clock a little behind the provider's is no forgery.
    expect((await loggedIn({ claims: { exp: lapsed + 90 } })).status).toBe(303)
})

test('an answer naming another issuer, a refused code and a login denied are told apart — 26.55, 26.57', async () => {
    const mixed = await loggedIn({}, { iss: 'https://evil.test' })
    expect(mixed.headers.get('x-reason')).toBe('failed')
    const spent = await loggedIn({}, { code: 'never granted' })
    expect(spent.headers.get('x-reason')).toBe('failed')
    expect(await spent.text()).not.toContain('invalid_grant')
    const denied = await loggedIn({}, { error: 'access_denied' })
    expect(denied.headers.get('x-reason')).toBe('denied')
})

// THE REVERT: read the keys at every login, and three logins read them three times.
test('the keys are read once an hour, and again for a key they do not hold — 26.56', async () => {
    const { login } = await import('#server/login.ts')
    const { inScope } = await import('#server/requestScope.ts')
    const { response } = await import('#server/response.ts')
    const one = login.oidc({
        issuer: provider.url.origin,
        clientId: 'client-1',
        redirectUri: '/finish',
    })
    /** Both legs in one request, whose cookies the second reads as the first wrote them. */
    const through = () =>
        inScope(new Request('http://app.test/'), async () => {
            await one.start()
            const { searchParams } = new URL(
                response().headers.get('location') ?? '',
            )
            const code = `code-${++codes}`
            GRANTS.set(code, { claims: { nonce: searchParams.get('nonce') } })
            return one
                .finish({ code, state: searchParams.get('state') ?? '' })
                .then(
                    () => 'in',
                    (thrown: { data: { reason: string } }) =>
                        thrown.data.reason,
                )
        })
    const { installServer } = await import('#server/installServer.ts')
    installServer()
    const started = Date.now()
    const read = keyReads
    const { invalidateConfig } = await import('#server/config.ts')
    process.env.ABIDE_PRINCIPAL_SECRET = 'login-secret'
    invalidateConfig()
    try {
        expect([await through(), await through(), await through()]).toEqual([
            'in',
            'in',
            'in',
        ])
        expect(keyReads - read).toBe(1)
        // A key made up is not a read of the provider each time.
        kid = 'key-2'
        expect([await through(), await through()]).toEqual(['failed', 'failed'])
        expect(keyReads - read).toBe(1)
        setSystemTime(started + 61_000)
        expect(await through()).toBe('in')
        expect(keyReads - read).toBe(2)
        setSystemTime(started + 61_000 + 60 * 60 * 1000)
        expect(await through()).toBe('in')
        expect(keyReads - read).toBe(3)
        // THE REVERT: throw what a read again threw, and these three are refused as failed.
        publishing = false
        const refusedBefore = refusedReads
        setSystemTime(started + 61_000 + 2 * 60 * 60 * 1000)
        expect([await through(), await through(), await through()]).toEqual([
            'in',
            'in',
            'in',
        ])
        // Asked once for each document, and not again by the logins after the first.
        expect(refusedReads - refusedBefore).toBe(2)
        publishing = true
        setSystemTime(started + 122_000 + 2 * 60 * 60 * 1000)
        expect(await through()).toBe('in')
        expect(keyReads - read).toBe(4)
    } finally {
        publishing = true
        setSystemTime()
        delete process.env.ABIDE_PRINCIPAL_SECRET
        invalidateConfig()
        kid = 'key-1'
    }
})

test('a provider asked to post its answer is answered from its own origin — 26.52', async () => {
    const { asked, answer } = await begun('startPosted')
    expect(asked.get('response_mode')).toBe('form_post')
    const [set] = answer.headers.getSetCookie()
    expect(set).toContain('SameSite=None')
    expect(set).toContain('Secure')
    GRANTS.set('code-posted', { claims: { nonce: asked.get('nonce') } })
    const posted = await fetch(`${base}/finishPosted`, {
        method: 'POST',
        redirect: 'manual',
        headers: { cookie: cookiesOf(answer), origin: provider.url.origin },
        body: new URLSearchParams({
            code: 'code-posted',
            state: asked.get('state') ?? '',
        }),
    })
    expect(posted.status).toBe(303)
    // No secret configured: the client names itself in the form.
    expect(exchange.authorization).toBeNull()
    expect(exchange.form.get('client_id')).toBe('client-1')
    expect(exchange.form.has('client_secret')).toBe(false)
})

test('an OAuth provider is asked who the token is for — 26.58', async () => {
    const { asked, cookie } = await begun('startOauth')
    expect(asked.has('nonce')).toBe(false)
    expect(asked.has('scope')).toBe(false)
    GRANTS.set('code-oauth', {})
    const answer = await finished(
        cookie,
        { code: 'code-oauth', state: asked.get('state') ?? '' },
        'finishOauth',
    )
    expect(answer.status).toBe(303)
    expect(exchange.form.get('client_secret')).toBe('secret-1')
    expect((await principalOf(answer)).sub).toBe('7')
})

// THE REVERT: drop the comparison in `metadata`'s read, and the browser is sent to the provider.
test('an issuer whose own document names another is refused — 26.56', async () => {
    const { login } = await import('#server/login.ts')
    const { inScope } = await import('#server/requestScope.ts')
    const other = login.oidc({
        issuer: `${provider.url.origin}/other`,
        clientId: 'client-1',
        redirectUri: '/finish',
    })
    const refused = await inScope(new Request('http://app.test/'), () =>
        other.start(),
    ).catch((thrown: unknown) => thrown)
    expect(login.isError(refused, 'LoginRefused') && refused.data).toEqual({
        reason: 'failed',
    })
})

test('a provider reached over plain http is refused as it is configured — 26.59', async () => {
    const { login } = await import('#server/login.ts')
    const options = { clientId: 'client-1', redirectUri: '/finish' }
    expect(() =>
        login.oidc({ ...options, issuer: 'http://accounts.example.com' }),
    ).toThrow('26.59')
    expect(() =>
        login.oauth({
            ...options,
            authorize: 'https://example.com/authorize',
            token: 'http://example.com/token',
            identify: () => ({ sub: '1' }),
        }),
    ).toThrow('26.59')
})

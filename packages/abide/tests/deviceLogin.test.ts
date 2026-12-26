// 26.30, 26.42-26.47, 25.7, 36.26, 36.28 — A DEVICE LOGIN, served: an app naming its login page
// (`ABIDE_LOGIN_URL`) says so in its health account, starts a device login for whoever asks, sends an
// anonymous browser to its login page and back, and lets one that comes back logged in approve or
// deny it on abide's own page — here as health and restoration log in, a proxy in front of the app
// naming the caller (54.28), served on a real listener for its peer.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { serveApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

let base = ''
let stop = (): void => {}
let ownPage = ''
let stopOwnPage = (): void => {}

const LAYOUT = `<script server>
import { middleware, trustedIdentity } from '@abide/abide/server'

middleware(
    trustedIdentity({
        header: 'x-forwarded-user',
        proxies: ['127.0.0.0/8', '::1'],
        claims: (name) => ({ name }),
    }),
)
</script>

<slot />
`

const ENVIRONMENT = {
    ...process.env,
    ABIDE_LOGIN_URL: '/login',
    ABIDE_PRINCIPAL_SECRET: 'login-secret',
}

beforeAll(async () => {
    ;[{ base, stop }, { base: ownPage, stop: stopOwnPage }] = await Promise.all(
        [
            serveApp(
                { 'layout.abide': LAYOUT, 'index.abide': '<main>home</main>' },
                ENVIRONMENT,
                ['--hostname', '127.0.0.1'],
            ),
            serveApp(
                { 'index.abide': '<main>home</main>' },
                { ...ENVIRONMENT, ABIDE_DEVICE_URL: '/approve' },
                ['--hostname', '127.0.0.1'],
            ),
        ],
    )
})

afterAll(() => {
    stop()
    stopOwnPage()
    removeTemporaryModules()
})

type Started = {
    device_code: string
    user_code: string
    verification_uri: string
    verification_uri_complete: string
    expires_in: number
    interval: number
}

/** A form posted as an RFC 8628 client posts it: no origin, and any answer taken. */
const formed = (path: string, body: string | Record<string, string>) =>
    Bun.fetch(`${base}/__abide/device/${path}`, {
        method: 'POST',
        body: new URLSearchParams(body),
    })

const polled = (login: Started) =>
    formed('token', {
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        device_code: login.device_code,
        client_id: 'a-client',
    })

/** What a poll is refused with: its status and its `error`. */
const refusedPoll = async (login: Started) => {
    const answer = await polled(login)
    const { error } = (await answer.json()) as { error: string }
    return [answer.status, error]
}

const posted = (
    path: string,
    body: Record<string, string>,
    headers: Record<string, string> = {},
) =>
    Bun.fetch(`${base}/__abide/device/${path}`, {
        method: 'POST',
        redirect: 'manual',
        headers: {
            'content-type': 'application/json',
            origin: base,
            ...headers,
        },
        body: JSON.stringify(body),
    })

const started = async (name = 'a laptop'): Promise<Started> =>
    (await (
        await formed('code', { client_id: 'a-client', name })
    ).json()) as Started

const page = (query: string, user?: string) =>
    Bun.fetch(`${base}/__abide/device?${query}`, {
        redirect: 'manual',
        headers: user === undefined ? {} : { 'x-forwarded-user': user },
    })

// THE REVERT: drop `login` from `reportHealth`'s account; it reads `undefined`.
test('the health account says the app names a login page — 25.7', async () => {
    const account = (await (
        await Bun.fetch(`${base}/__abide/health`)
    ).json()) as { login?: boolean }
    expect(account.login).toBe(true)
})

// THE REVERT: drop `pageAddress` for the request's own URL; the page is answered at `/__abide/device/code`.
test('a device login started answers two codes, the page to approve it on, its life and its interval — 26.30', async () => {
    const login = await started()
    expect(login.device_code.length).toBeGreaterThanOrEqual(43)
    expect(login.user_code).toMatch(
        /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/,
    )
    expect(login.verification_uri).toBe(`${base}/__abide/device`)
    expect(login.verification_uri_complete).toBe(
        `${base}/__abide/device?code=${login.user_code}`,
    )
    expect([login.expires_in, login.interval]).toEqual([600, 5])
})

// THE REVERT: refuse every anonymous caller in the page handler; it answers 401.
test('an anonymous browser is sent to the login page and back to the code, and refused if back anonymous still — 26.46', async () => {
    const { user_code: userCode } = await started()
    const answer = await page(`code=${userCode}`)
    expect(answer.status).toBe(303)
    const login = new URL(answer.headers.get('location') as string)
    expect(`${login.origin}${login.pathname}`).toBe(`${base}/login`)
    const back = new URL(login.searchParams.get('return') as string)
    expect(`${back.origin}${back.pathname}`).toBe(`${base}/__abide/device`)
    expect(back.searchParams.get('code')).toBe(userCode)
    // THE REVERT: drop the `returned` test; the browser is sent round again.
    expect((await page(back.search.slice(1))).status).toBe(401)
    expect((await page(back.search.slice(1), 'grace')).status).toBe(200)
})

// 26.47 — THE BARE PAGE. THE REVERT: write the name into the page unescaped; the script tag survives.
// THE REVERT: drop the `content-security-policy` header; another site can frame the Approve button.
test('the approval page carries no stylesheet, script or class, names its pieces, and escapes the name — 26.47', async () => {
    const { user_code: userCode } = await started(
        '<script>alert(1)</script> nas',
    )
    const answer = await page(`code=${userCode.toLowerCase()}`, 'grace')
    expect(answer.headers.get('content-security-policy')).toContain(
        "frame-ancestors 'none'",
    )
    const html = await answer.text()
    expect(html).not.toMatch(/<script|<style|<link|\sclass=|\sstyle=/)
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; nas')
    expect(html).toContain('data-device-approval data-state="pending"')
    for (const piece of ['request', 'status', 'actions'])
        expect(html).toContain(`data-device-approval-${piece}`)
    expect(html).toContain(userCode)
    const entering = await (await page('', 'grace')).text()
    expect(entering).toContain('data-state="enter"')
    expect(entering).toContain('data-device-approval-code')
    expect(await (await page('code=ZZZZ-ZZZZ', 'grace')).text()).toContain(
        'data-state="ended"',
    )
})

// 26.43, 26.45 — APPROVED WITH A FORM POSTED WITH NO SCRIPT, answered back to the page (16.38), and the
// seal then answered to the poll alone. THE REVERT: leave `state` pending in `decided`; the poll never
// reads approved.
test('a form posted from the page approves the login, and the poll is answered its seal once — 26.43, 26.45', async () => {
    const login = await started()
    expect(await refusedPoll(login)).toEqual([400, 'authorization_pending'])
    const approval = await Bun.fetch(`${base}/__abide/device/approve`, {
        method: 'POST',
        redirect: 'manual',
        headers: {
            'content-type': 'application/x-www-form-urlencoded',
            accept: 'text/html',
            origin: base,
            referer: login.verification_uri_complete,
            'x-forwarded-user': 'grace',
        },
        body: `code=${login.user_code}`,
    })
    expect(approval.status).toBe(303)
    expect(approval.headers.get('location')).toBe(
        login.verification_uri_complete,
    )
    expect(
        await (await page(`code=${login.user_code}`, 'grace')).text(),
    ).toContain('data-state="approved"')
    const granted = await polled(login)
    expect([
        granted.status,
        granted.headers.get('cache-control'),
        granted.headers.get('pragma'),
    ]).toEqual([200, 'no-store', 'no-cache'])
    const {
        access_token: seal,
        token_type,
        expires_in,
    } = (await granted.json()) as {
        access_token: string
        token_type: string
        expires_in: number
    }
    expect(token_type).toBe('Bearer')
    expect(expires_in).toBeGreaterThan(0)
    const document = (await (
        await Bun.fetch(`${base}/__abide/principal`, {
            headers: { authorization: `bearer ${seal}` },
        })
    ).json()) as { authenticated: boolean; name?: string }
    expect(document).toMatchObject({ authenticated: true, name: 'grace' })
    expect(await refusedPoll(login)).toEqual([400, 'expired_token'])
})

// THE REVERT: keep a denied login past its answer in `pollDeviceLogin`; the next poll reads denied again.
test('a denied login answers its poll denied once, and a decided one refuses a second decision — 26.43, 26.45', async () => {
    const login = await started()
    const grace = { 'x-forwarded-user': 'grace' }
    expect(
        (await posted('deny', { code: login.user_code }, grace)).status,
    ).toBe(200)
    expect(
        (await posted('approve', { code: login.user_code }, grace)).status,
    ).toBe(409)
    expect(await refusedPoll(login)).toEqual([400, 'access_denied'])
    expect(await refusedPoll(login)).toEqual([400, 'expired_token'])
})

// 16.13 — ANOTHER SITE CANNOT POST AN APPROVAL for a browser signed in here. THE REVERT: mount the
// approval as a `GET`; it carries no origin gate.
test('an approval posted from another origin is refused — 26.45, 16.13', async () => {
    const login = await started()
    const answer = await posted(
        'approve',
        { code: login.user_code },
        { origin: 'https://evil.test', 'x-forwarded-user': 'grace' },
    )
    expect(answer.status).toBe(403)
    expect(await refusedPoll(login)).toEqual([400, 'authorization_pending'])
})

// THE REVERT: drop the `signedInPerson` test from `requested`; an anonymous caller reads who is asking.
test('a signed-in caller reads the login a code names, and an anonymous one is refused — 26.44', async () => {
    const login = await started('the nas')
    const read = (user?: string) =>
        Bun.fetch(`${base}/__abide/device/request?code=${login.user_code}`, {
            headers: user === undefined ? {} : { 'x-forwarded-user': user },
        })
    expect((await read()).status).toBe(401)
    expect(await (await read('grace')).json()).toMatchObject({
        userCode: login.user_code,
        name: 'the nas',
        address: '127.0.0.1',
        state: 'pending',
    })
})

// 26.46, 36.28 — THE APP'S OWN PAGE, where it names one. THE REVERT: drop the `deviceUrl` arm; the bare
// page answers in its place.
test("the approval page redirects to the app's own where ABIDE_DEVICE_URL names one, carrying the code — 26.46, 36.28", async () => {
    const answer = await Bun.fetch(`${ownPage}/__abide/device?code=BCDF-GHJK`, {
        redirect: 'manual',
    })
    expect(answer.status).toBe(303)
    expect(answer.headers.get('location')).toBe(
        `${ownPage}/approve?code=BCDF-GHJK`,
    )
})

// 38.297 — AN APP FILING NO `allowSnapshot` answers no snapshot at all. THE REVERT: answer it where no
// `allowSnapshot` is filed; this app's data folder is handed to anyone.
test('an app filing no allowSnapshot answers no snapshot — 38.297', async () => {
    expect((await Bun.fetch(`${base}/__abide/snapshot`)).status).toBe(404)
})

// 26.30, 26.43 — WHAT AN RFC 8628 CLIENT GETS WRONG IS SAID BY ITS OAUTH `error`. THE REVERT: read a
// parameter given twice as its first; the doubled `client_id` starts a login.
test('a device login asked for wrongly is answered its OAuth error — 26.30, 26.43', async () => {
    const errorOf = async (path: string, body: string) => {
        const answer = await formed(path, body)
        return [
            answer.status,
            ((await answer.json()) as { error: string }).error,
        ]
    }
    expect(await errorOf('code', 'name=a')).toEqual([400, 'invalid_request'])
    expect(await errorOf('code', 'client_id=a&client_id=b')).toEqual([
        400,
        'invalid_request',
    ])
    expect(await errorOf('token', 'grant_type=password&client_id=a')).toEqual([
        400,
        'unsupported_grant_type',
    ])
    expect(await errorOf('token', 'client_id=a&device_code=b')).toEqual([
        400,
        'invalid_request',
    ])
})

// 26.51 — A BUILD FROM BEFORE 26.30's WIRE sends JSON, and is answered in the shape it reads. THE
// REVERT: drop the `sentAsJson` arms; its login is refused `invalid_request`.
test('a device login asked for in JSON is answered as builds before the OAuth wire read it — 26.51', async () => {
    const login = (await (await posted('code', { name: 'old' })).json()) as {
        deviceCode: string
        userCode: string
        expiresIn: number
    }
    expect(login.expiresIn).toBe(600)
    const asked = async () =>
        (await posted('token', { deviceCode: login.deviceCode })).json()
    expect(await asked()).toEqual({ state: 'pending' })
    await posted(
        'approve',
        { code: login.userCode },
        { 'x-forwarded-user': 'grace' },
    )
    expect(await asked()).toMatchObject({
        state: 'approved',
        seal: expect.any(String),
    })
    expect(await asked()).toEqual({ state: 'ended' })
})

// 21.26 — A 401 SAYS WHAT IT WOULD TAKE, and that the bearer it was sent was not taken. THE REVERT: drop
// the header from `stamp`; both read null.
test('a 401 carries a Bearer challenge — 21.26', async () => {
    const { user_code } = await started()
    const challenged = async (headers: Record<string, string>) => {
        const answer = await Bun.fetch(
            `${base}/__abide/device/request?code=${user_code}`,
            { headers },
        )
        expect(answer.status).toBe(401)
        return answer.headers.get('www-authenticate')
    }
    expect(await challenged({})).toBe(`Bearer realm="${base}"`)
    expect(await challenged({ authorization: 'Bearer nonsense' })).toBe(
        `Bearer realm="${base}", error="invalid_token"`,
    )
})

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
    deviceCode: string
    userCode: string
    verificationUri: string
    verificationUriComplete: string
    expiresIn: number
    interval: number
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
    (await (await posted('code', { name })).json()) as Started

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
    expect(login.deviceCode.length).toBeGreaterThanOrEqual(43)
    expect(login.userCode).toMatch(
        /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/,
    )
    expect(login.verificationUri).toBe(`${base}/__abide/device`)
    expect(login.verificationUriComplete).toBe(
        `${base}/__abide/device?code=${login.userCode}`,
    )
    expect([login.expiresIn, login.interval]).toEqual([600, 5])
})

// THE REVERT: refuse every anonymous caller in the page handler; it answers 401.
test('an anonymous browser is sent to the login page and back to the code, and refused if back anonymous still — 26.46', async () => {
    const { userCode } = await started()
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
    const { userCode } = await started('<script>alert(1)</script> nas')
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
    const asked = async () =>
        (await posted('token', { deviceCode: login.deviceCode })).json()
    expect(await asked()).toEqual({ state: 'pending' })
    const approval = await Bun.fetch(`${base}/__abide/device/approve`, {
        method: 'POST',
        redirect: 'manual',
        headers: {
            'content-type': 'application/x-www-form-urlencoded',
            accept: 'text/html',
            origin: base,
            referer: login.verificationUriComplete,
            'x-forwarded-user': 'grace',
        },
        body: `code=${login.userCode}`,
    })
    expect(approval.status).toBe(303)
    expect(approval.headers.get('location')).toBe(login.verificationUriComplete)
    expect(
        await (await page(`code=${login.userCode}`, 'grace')).text(),
    ).toContain('data-state="approved"')
    const { state, seal } = (await asked()) as { state: string; seal: string }
    expect(state).toBe('approved')
    const document = (await (
        await Bun.fetch(`${base}/__abide/principal`, {
            headers: { authorization: `Bearer ${seal}` },
        })
    ).json()) as { authenticated: boolean; name?: string }
    expect(document).toMatchObject({ authenticated: true, name: 'grace' })
    expect(
        (await posted('token', { deviceCode: login.deviceCode })).status,
    ).toBe(404)
})

// THE REVERT: drop the `denied` arm from the token handler; the denied login reads pending until it lapses.
test('a denied login refuses its poll, and a decided one refuses a second decision — 26.43, 26.45', async () => {
    const login = await started()
    const grace = { 'x-forwarded-user': 'grace' }
    expect((await posted('deny', { code: login.userCode }, grace)).status).toBe(
        200,
    )
    expect(
        (await posted('approve', { code: login.userCode }, grace)).status,
    ).toBe(409)
    expect(
        (await posted('token', { deviceCode: login.deviceCode })).status,
    ).toBe(403)
    expect(
        (await posted('token', { deviceCode: login.deviceCode })).status,
    ).toBe(404)
})

// 16.13 — ANOTHER SITE CANNOT POST AN APPROVAL for a browser signed in here. THE REVERT: mount the
// approval as a `GET`; it carries no origin gate.
test('an approval posted from another origin is refused — 26.45, 16.13', async () => {
    const login = await started()
    const answer = await posted(
        'approve',
        { code: login.userCode },
        { origin: 'https://evil.test', 'x-forwarded-user': 'grace' },
    )
    expect(answer.status).toBe(403)
    expect(
        await (await posted('token', { deviceCode: login.deviceCode })).json(),
    ).toEqual({ state: 'pending' })
})

// THE REVERT: drop the `handedSeal` test from `shownLogin`; an anonymous caller reads who is asking.
test('a signed-in caller reads the login a code names, and an anonymous one is refused — 26.44', async () => {
    const login = await started('the nas')
    const read = (user?: string) =>
        Bun.fetch(`${base}/__abide/device/request?code=${login.userCode}`, {
            headers: user === undefined ? {} : { 'x-forwarded-user': user },
        })
    expect((await read()).status).toBe(401)
    expect(await (await read('grace')).json()).toMatchObject({
        userCode: login.userCode,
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

// 38.297 — AN APP FILING NO `onSnapshot` answers no snapshot at all. THE REVERT: answer it where no
// `onSnapshot` is filed; this app's data folder is handed to anyone.
test('an app filing no onSnapshot answers no snapshot — 38.297', async () => {
    expect((await Bun.fetch(`${base}/__abide/snapshot`)).status).toBe(404)
})

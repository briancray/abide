// 26.30, 25.7, 36.26 — LOGGING IN THE NATIVE APP OR A COMMAND through a browser: an app naming its
// login page (`APP_LOGIN_URL`) says so in its health account, sends an anonymous browser there and
// back, and hands the seal of one that comes back logged in — here as health and restoration log in,
// a proxy in front of the app naming the caller (54.28), served on a real listener for its peer.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { serveApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

let base = ''
let stop = (): void => {}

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

beforeAll(async () => {
    ;({ base, stop } = await serveApp(
        { 'layout.abide': LAYOUT, 'index.abide': '<main>home</main>' },
        {
            ...process.env,
            APP_LOGIN_URL: '/login',
            ABIDE_PRINCIPAL_SECRET: 'login-secret',
        },
        ['--hostname', '127.0.0.1'],
    ))
}, 30_000)

afterAll(() => {
    stop()
    removeTemporaryModules()
})

const BACK = 'http://127.0.0.1:9/nonce'

const loggingIn = (query: string, user?: string) =>
    Bun.fetch(`${base}/__abide/login/native?${query}`, {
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

// THE REVERT: refuse every anonymous caller in the handler, as before `APP_LOGIN_URL`; it answers 401.
test('an anonymous browser is sent to the login page, its return this same login — 26.30, 36.26', async () => {
    const answer = await loggingIn(`return=${encodeURIComponent(BACK)}`)
    expect(answer.status).toBe(303)
    const login = new URL(answer.headers.get('location') as string)
    expect(`${login.origin}${login.pathname}`).toBe(`${base}/login`)
    const self = new URL(login.searchParams.get('return') as string)
    expect(`${self.origin}${self.pathname}`).toBe(
        `${base}/__abide/login/native`,
    )
    expect(self.searchParams.get('return')).toBe(BACK)
    // Back from the login page, the proxy now naming them: the seal goes to loopback.
    const back = await loggingIn(self.search.slice(1), 'grace')
    expect(back.status).toBe(303)
    const handed = new URL(back.headers.get('location') as string)
    expect(`${handed.origin}${handed.pathname}`).toBe(BACK)
    expect(handed.searchParams.get('seal')).toBeString()
})

// THE REVERT: drop the `returned` test from the handler; the browser is sent round again.
test('a browser back from the login page anonymous still is refused, not sent round again — 26.30', async () => {
    const answer = await loggingIn(
        `return=${encodeURIComponent(BACK)}&returned=1`,
    )
    expect(answer.status).toBe(401)
})

// THE REVERT: drop the `seal !== undefined` arm; a caller the proxy names is sent to the login page.
test('a caller the proxy already names is handed the seal at once — 26.30', async () => {
    const answer = await loggingIn(
        `return=${encodeURIComponent(BACK)}`,
        'grace',
    )
    expect(answer.status).toBe(303)
    const handed = new URL(answer.headers.get('location') as string)
    expect(handed.origin).toBe('http://127.0.0.1:9')
    expect(handed.searchParams.get('seal')).toBeString()
})

// 38.297 — AN APP FILING NO `onSnapshot` answers no snapshot at all. THE REVERT: answer it where no
// `onSnapshot` is filed; this app's data folder is handed to anyone.
test('an app filing no onSnapshot answers no snapshot — 38.297', async () => {
    expect((await Bun.fetch(`${base}/__abide/snapshot`)).status).toBe(404)
})

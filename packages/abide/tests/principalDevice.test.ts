// 26.48, 26.49 — `principal.device`: a device login read and decided by an app's own handlers, as the
// person signed in, driven through the whole request path of an app booted in this process.

import { afterAll, expect, test } from 'bun:test'

import { principal, rpc } from '#server'
import { MOUNT } from '#shared/mount.ts'
import {
    BROWSER_PRINCIPAL_DEVICE,
    PRINCIPAL_DEVICE,
    principalDevice,
} from '#shared/principalDevice.ts'
import { reactive } from '#shared/reactive/index.ts'

import { inMemoryApp } from './inMemoryApp.ts'

const saved = process.env.ABIDE_PRINCIPAL_SECRET
process.env.ABIDE_PRINCIPAL_SECRET = 'device-secret'

const app = await inMemoryApp({
    'look.rpc.ts': {
        default: rpc(async ({ code }: { code: string }) => {
            const login = principal.device(code)
            return {
                request: await login.request,
                status: (await login.error)?.status,
            }
        }),
    },
    'approve.rpc.ts': {
        default: rpc.POST(async ({ code }: { code: string }) => {
            const login = principal.device(code)
            const before = (await login.request)?.state
            await login.approve()
            return [before, (await login.request)?.state]
        }),
    },
    'deny.rpc.ts': {
        default: rpc.POST(async ({ code }: { code: string }) => {
            const login = principal.device(code)
            const before = (await login.request)?.state
            await login.deny()
            return [before, (await login.request)?.state]
        }),
    },
})

afterAll(async () => {
    await app.stop()
    if (saved === undefined) delete process.env.ABIDE_PRINCIPAL_SECRET
    else process.env.ABIDE_PRINCIPAL_SECRET = saved
})

const ADA = { name: 'ada' }

const posted = (
    path: string,
    body: unknown,
    principal?: Record<string, unknown>,
) =>
    app.fetch(
        new Request(`http://127.0.0.1${path}`, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                origin: 'http://127.0.0.1',
            },
            body: JSON.stringify(body),
        }),
        principal === undefined ? {} : { principal },
    )

const asked = async (path: string, fields: Record<string, string>) =>
    (
        await app.fetch(
            new Request(`http://127.0.0.1/__abide/device/${path}`, {
                method: 'POST',
                body: new URLSearchParams({ client_id: 'the nas', ...fields }),
            }),
        )
    ).json()

const started = async (): Promise<{ deviceCode: string; userCode: string }> => {
    const login = await asked('code', {})
    return { deviceCode: login.device_code, userCode: login.user_code }
}

const looked = async (code: string, principal?: Record<string, unknown>) =>
    (
        await app.fetch(
            new Request(`http://127.0.0.1/look?code=${code}`),
            principal === undefined ? {} : { principal },
        )
    ).json()

// THE REVERT: read the request in `SERVER_PRINCIPAL_DEVICE` without `requested`'s sign-in test; the
// anonymous caller reads who is asking.
test('principal.device reads the login a code names as the person signed in, and refuses anyone else — 26.48', async () => {
    const { userCode } = await started()
    expect(await looked(userCode, ADA)).toMatchObject({
        request: { userCode, name: 'the nas', state: 'pending' },
    })
    expect(await looked(userCode)).toEqual({ status: 401 })
    expect(await looked('ZZZZ-ZZZZ', ADA)).toEqual({ status: 404 })
})

// THE REVERT: drop the refresh from `principalDevice`'s `decided`; the request still reads pending.
test('approving through principal.device answers the poll its seal, and reads the login again — 26.49', async () => {
    const { deviceCode, userCode } = await started()
    expect(
        await (await posted('/approve', { code: userCode }, ADA)).json(),
    ).toEqual(['pending', 'approved'])
    const granted = await asked('token', {
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        device_code: deviceCode,
    })
    expect(granted.access_token).toBeString()
    const other = await started()
    expect(
        await (await posted('/deny', { code: other.userCode }, ADA)).json(),
    ).toEqual(['pending', 'denied'])
    // A second decision is refused, and the refusal reaches the handler that made it.
    expect(
        (await posted('/approve', { code: other.userCode }, ADA)).status,
    ).toBe(409)
})

// 26.50 — A PAGE ASKS ITS OWN SERVER, under the app's mount: what an app's approval page needs and
// could not spell itself. THE REVERT: send the page's asks to the bare `DEVICE_*_ADDRESS`; under
// `/docs` they leave the app.
test("a page's principal.device asks its own server under the app's mount — 26.50", async () => {
    const asked: string[] = []
    const realFetch = globalThis.fetch
    const realMount = MOUNT.current
    MOUNT.current = () => '/docs'
    globalThis.fetch = (async (input: string, init?: RequestInit) => {
        asked.push(`${init?.method ?? 'GET'} ${input.split('?')[0]}`)
        return Response.json({ userCode: 'BCDF-GHJK', state: 'pending' })
    }) as typeof fetch
    try {
        await BROWSER_PRINCIPAL_DEVICE.request('BCDF-GHJK')
        await BROWSER_PRINCIPAL_DEVICE.decide('BCDF-GHJK', 'approved')
        await BROWSER_PRINCIPAL_DEVICE.decide('BCDF-GHJK', 'denied')
    } finally {
        globalThis.fetch = realFetch
        MOUNT.current = realMount
    }
    expect(asked).toEqual([
        'GET /docs/__abide/device/request',
        'POST /docs/__abide/device/approve',
        'POST /docs/__abide/device/deny',
    ])
})

// 26.48 — A CODE THAT CHANGES IS FOLLOWED, as a page's `route.query` changes. THE REVERT: read the code
// once outside `read` in `principalDevice`; the second read asks for the first code again.
test('principal.device given a Reactive code reads the login again when the code changes, and decides the current one — 26.48, 26.49', async () => {
    const asked: string[] = []
    const decided: string[] = []
    const filled = { ...PRINCIPAL_DEVICE }
    PRINCIPAL_DEVICE.request = async (code) => {
        asked.push(code)
        return {
            userCode: code,
            name: 'the nas',
            address: null,
            startedAt: '',
            expiresAt: '',
            state: 'pending',
        }
    }
    PRINCIPAL_DEVICE.decide = async (code) => void decided.push(code)
    try {
        const code = reactive('BCDF-GHJK')
        const login = principalDevice(code)
        expect((await login.request)?.userCode).toBe('BCDF-GHJK')
        code.set('LMNP-QRST')
        expect((await login.request)?.userCode).toBe('LMNP-QRST')
        await login.approve()
        expect(decided).toEqual(['LMNP-QRST'])
        expect(asked.slice(0, 2)).toEqual(['BCDF-GHJK', 'LMNP-QRST'])
    } finally {
        Object.assign(PRINCIPAL_DEVICE, filled)
    }
})

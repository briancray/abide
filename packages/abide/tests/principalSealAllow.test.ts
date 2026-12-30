// 26.70-26.72 — `principal.seal`'s `allow`: a seal that opens what it lists and nothing else, driven
// through the whole request path of an app booted in this process.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { middleware, onPrincipal, principal, rpc } from '#server'
import { MOUNT } from '#shared/mount.ts'

import { inMemoryApp } from './inMemoryApp.ts'

const DAY = 86_400_000
const saved = process.env.ABIDE_PRINCIPAL_SECRET
process.env.ABIDE_PRINCIPAL_SECRET = 'allowing-secret'

let ran: string[] = []
const answering = (name: string) => () => {
    ran.push(name)
    return name
}
const sync = rpc.POST(answering('sync'))
const getItem = rpc(({ id }: { id: string }) => {
    ran.push(`item ${id}`)
    return id
})
const newest = rpc(answering('newest'))
const secrets = rpc(answering('secrets'))

const app = await inMemoryApp({
    'homes/sync.rpc.ts': { default: sync },
    'items/[id].rpc.ts': { default: getItem },
    'items/newest.rpc.ts': { default: newest },
    'secrets.rpc.ts': { default: secrets },
})

const unfile: (() => void)[] = []
beforeAll(() => {
    unfile.push(onPrincipal((claims) => claims as Record<string, unknown>))
})
afterAll(async () => {
    for (const each of unfile) each()
    if (saved === undefined) delete process.env.ABIDE_PRINCIPAL_SECRET
    else process.env.ABIDE_PRINCIPAL_SECRET = saved
    await app.stop()
})

type Allow = Parameters<typeof principal.seal>[1]['allow']
const sealed = (allow?: Allow) =>
    app.run(() => principal.seal({ name: 'maya' }, { ttl: DAY, allow }))

async function status(
    seal: string,
    path: string,
    { method = 'GET', headers = {} }: RequestInit = {},
): Promise<number> {
    const answer = await app.fetch(
        new Request(`http://127.0.0.1${path}`, {
            method,
            headers: {
                authorization: `Bearer ${seal}`,
                'content-type': 'application/json',
                ...(headers as Record<string, string>),
            },
            ...(method === 'POST' ? { body: '{}' } : {}),
        }),
    )
    return answer.status
}

// THE REVERT: hand every request to the lane whatever `sealAllows` says, and `/secrets` is 200.
test('a seal opens the handlers its allow lists, and refuses every other address before it runs — 26.70', async () => {
    const seal = await sealed([sync])
    ran = []
    expect(await status(seal, '/homes/sync', { method: 'POST' })).toBe(200)
    expect(ran).toEqual(['sync'])
    for (const path of [
        '/secrets',
        '/items/7',
        '/',
        '/nothing',
        '/__abide/mcp',
        '/__abide/openapi.json',
        '/__abide/device',
        '/__abide/snapshot',
        '/__abide/principal/at',
        '/__abide/releases/latest.json',
        '/%zz',
    ])
        expect(`${path} ${await status(seal, path)}`).toBe(`${path} 403`)
    // The same address by a method the handler does not answer.
    expect(await status(seal, '/homes/sync')).toBe(403)
    expect(
        await status(seal, '/__abide/device/approve', { method: 'POST' }),
    ).toBe(403)
    expect(ran).toEqual(['sync'])
})

test('who it is and the app’s health are answered to every seal, one opening nothing among them — 26.70', async () => {
    const seal = await sealed([])
    const answer = await app.fetch(
        new Request('http://127.0.0.1/__abide/principal', {
            headers: { authorization: `Bearer ${seal}` },
        }),
    )
    expect(await answer.json()).toMatchObject({
        authenticated: true,
        name: 'maya',
    })
    expect(await status(seal, '/__abide/health')).toBe(200)
    expect(await status(seal, '/secrets')).toBe(403)
})

// THE REVERT: match the address rather than the handler routing finds, and `/items/newest` is 200.
test('a listed handler with a parameter opens at every value of it, and no route more specific — 26.70', async () => {
    const seal = await sealed([getItem])
    expect(await status(seal, '/items/7')).toBe(200)
    expect(await status(seal, '/items/7', { method: 'HEAD' })).toBe(200)
    expect(await status(seal, '/items/newest')).toBe(403)
})

test('a seal given no allow opens everything, as a cookie beside a narrower one does — 26.70, 26.28', async () => {
    expect(await status(await sealed(), '/secrets')).toBe(200)
    expect(
        await status(await sealed([]), '/secrets', {
            headers: { cookie: `abide-principal=${await sealed()}` },
        }),
    ).toBe(200)
    // And carried as the cookie, it opens no more than as a bearer.
    expect(
        await status('none', '/secrets', {
            headers: { cookie: `abide-principal=${await sealed([])}` },
        }),
    ).toBe(403)
})

// THE REVERT: open by the release address alone, and a seal pasted in a terminal sends a release.
test('install opens the installer and what it fetches, and never the keep a release is sent to — 26.71', async () => {
    const seal = await sealed(['install'])
    // 404 is the mount's own answer: this app keeps no release.
    for (const path of [
        '/__abide/install',
        '/__abide/install.ps1',
        '/__abide/releases/latest.json',
    ])
        expect(`${path} ${await status(seal, path)}`).toBe(`${path} 404`)
    expect(await status(seal, '/__abide/releases', { method: 'POST' })).toBe(
        403,
    )
    expect(await status(seal, '/secrets')).toBe(403)
})

// THE REVERT: keep the address with its mount, and moving the app refuses `/homes/sync`.
test('a seal opens the same handler wherever the app is mounted — 26.70, 16.10', async () => {
    const standing = MOUNT.current
    MOUNT.current = () => '/docs'
    let seal: string
    try {
        expect(sync.address).toBe('/docs/homes/sync')
        seal = await sealed([sync])
    } finally {
        MOUNT.current = standing
    }
    expect(await status(seal, '/homes/sync', { method: 'POST' })).toBe(200)
})

test('no middleware runs for a refused seal, and no error page is painted for it — 26.70', async () => {
    let asked = 0
    const drop = middleware((next) => {
        asked += 1
        return next()
    })
    const guarded = await inMemoryApp({
        'secrets.rpc.ts': { default: secrets },
    })
    try {
        const seal = await guarded.run(() =>
            principal.seal({ name: 'maya' }, { ttl: DAY, allow: [] }),
        )
        const answer = await guarded.fetch(
            new Request('http://127.0.0.1/secrets', {
                headers: {
                    authorization: `Bearer ${seal}`,
                    accept: 'text/html',
                },
            }),
        )
        expect(answer.status).toBe(403)
        expect(answer.headers.get('content-type')).toBe(
            'application/problem+json',
        )
        expect(asked).toBe(0)
    } finally {
        drop()
        await guarded.stop()
    }
})

test('an allow changed after sealing signs nobody in — 26.70, 26.13', async () => {
    const [header, payload, signed] = (await sealed([])).split('.') as [
        string,
        string,
        string,
    ]
    const named = JSON.parse(Buffer.from(header, 'base64url').toString())
    const authenticated = async (changed: object) => {
        const forged = Buffer.from(JSON.stringify(changed)).toString(
            'base64url',
        )
        const answer = await app.fetch(
            new Request('http://127.0.0.1/__abide/principal', {
                headers: {
                    authorization: `Bearer ${forged}.${payload}.${signed}`,
                },
            }),
        )
        return ((await answer.json()) as { authenticated: boolean })
            .authenticated
    }
    expect(await authenticated(named)).toBe(true)
    expect(await authenticated({ ...named, allow: ['GET /secrets'] })).toBe(
        false,
    )
    expect(await authenticated({ ...named, allow: undefined })).toBe(false)
    expect(await authenticated({ ...named, alg: 'none' })).toBe(false)
})

test('an allow listing a handler with no address throws — 26.72', () => {
    expect(() =>
        principal.seal(
            { name: 'maya' },
            { ttl: DAY, allow: [rpc(() => 'unmounted')] },
        ),
    ).toThrow('RULEBOOK 26.72')
})

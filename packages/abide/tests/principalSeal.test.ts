// 26.38-26.41 — `principal.seal`: a seal issued to a machine, sent as its bearer, driven through the
// whole request path of an app booted in this process.

import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test'

import { onPrincipal, principal, refuse, rpc } from '#server'
import { BROWSER_PRINCIPAL } from '#shared/principal.ts'

import { inMemoryApp } from './inMemoryApp.ts'

const DAY = 86_400_000
const saved = process.env.ABIDE_PRINCIPAL_SECRET
process.env.ABIDE_PRINCIPAL_SECRET = 'issuing-secret'

const machines = new Set<string>()
let unfile = (): void => {}

const app = await inMemoryApp({
    'issue.rpc.ts': {
        default: rpc.POST(async ({ ttl }: { ttl: number }) => ({
            seal: principal.seal({ machine: 'nas' }, { ttl }),
            authenticated: await principal.authenticated,
        })),
    },
    'whoami.rpc.ts': {
        default: rpc(async () => ({
            authenticated: await principal.authenticated,
            machine: (await principal.resolved).machine,
        })),
    },
})

beforeEach(() => {
    machines.add('nas')
    unfile = onPrincipal((claims) => {
        if (!machines.has((claims as { machine: string }).machine))
            throw refuse(401, 'removed')
        return claims
    })
})

afterEach(() => unfile())

afterAll(async () => {
    if (saved === undefined) delete process.env.ABIDE_PRINCIPAL_SECRET
    else process.env.ABIDE_PRINCIPAL_SECRET = saved
    await app.stop()
})

const issue = (ttl: number) =>
    app.fetch(
        new Request('http://127.0.0.1/issue', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ ttl }),
        }),
    )

const issued = async (ttl: number): Promise<string> =>
    ((await (await issue(ttl)).json()) as { seal: string }).seal

const asked = (path: string, seal: string) =>
    app.fetch(
        new Request(`http://127.0.0.1${path}`, {
            headers: { authorization: `Bearer ${seal}` },
        }),
    )

// THE REVERT: have `issue` call `set`; the answer is authenticated and carries the cookie.
test('an issued seal signs its bearer in until the resolver turns it away — 26.38', async () => {
    const answer = await issue(DAY)
    const { seal, authenticated } = (await answer.json()) as {
        seal: string
        authenticated: boolean
    }
    expect(authenticated).toBe(false)
    expect(answer.headers.get('set-cookie') ?? '').not.toContain(
        'abide-principal',
    )
    expect(answer.headers.get('abide-principal')).toBeNull()
    expect(await (await asked('/whoami', seal)).json()).toEqual({
        authenticated: true,
        machine: 'nas',
    })
    machines.delete('nas')
    expect(await (await asked('/whoami', seal)).json()).toMatchObject({
        authenticated: false,
    })
})

// THE REVERT: drop the `issued` test from `resolvePrincipal`; the answer carries `abide-seal`. THE
// REVERT: drop it from `handedSeal`; the device login is approved with a seal for another full life.
test('an issued seal is never sealed again, refreshed or by a login — 26.40', async () => {
    // Less than half a sign-in's life left, where 26.15 refreshes a sign-in's.
    const seal = await issued(DAY)
    const answer = await asked('/whoami', seal)
    expect(answer.status).toBe(200)
    expect(answer.headers.get('abide-seal')).toBeNull()
    const started = (await (
        await app.fetch(
            new Request('http://127.0.0.1/__abide/device/code', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: '{}',
            }),
        )
    ).json()) as { userCode: string }
    const approval = await app.fetch(
        new Request('http://127.0.0.1/__abide/device/approve', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                origin: 'http://127.0.0.1',
                authorization: `Bearer ${seal}`,
            },
            body: JSON.stringify({ code: started.userCode }),
        }),
    )
    expect(approval.status).toBe(401)
})

test('an issued seal lapses at its ttl — 26.38', async () => {
    const seal = await issued(1)
    // `exp` is whole seconds, rounded down, so a life under one has lapsed as it is made.
    expect(await (await asked('/whoami', seal)).json()).toMatchObject({
        authenticated: false,
    })
})

test('sealing without an onPrincipal throws — 26.39', () => {
    unfile()
    expect(() => principal.seal({ machine: 'nas' }, { ttl: DAY })).toThrow(
        'RULEBOOK 26.39',
    )
})

test('a ttl that is no positive number throws, and so does a browser — 26.41', () => {
    for (const ttl of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
        expect(() => principal.seal({ machine: 'nas' }, { ttl })).toThrow(
            'RULEBOOK 26.41',
        )
    expect(() => BROWSER_PRINCIPAL.seal({}, { ttl: DAY })).toThrow(
        'RULEBOOK 26.41',
    )
})

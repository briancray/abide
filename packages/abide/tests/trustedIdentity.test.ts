// 54.28-54.30 — A CALLER A TRUSTED PROXY NAMES: served on a real listener, since what decides is the
// peer `request.ip` answers, and a call made in process has none.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { serveApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

let base = ''
let stop = (): void => {}

const HANDLER = (
    proxies: string,
) => `import { principal, rpc, signedIn, trustedIdentity } from '@abide/abide/server'

const trust = trustedIdentity({
    header: 'x-forwarded-user',
    proxies: ${proxies},
    claims: (name) => ({ name }),
})

export default rpc(async () => (await principal.resolved).name, {
    middleware: [trust, signedIn],
    description: 'Who the caller is.',
})
`

beforeAll(async () => {
    ;({ base, stop } = await serveApp(
        {
            'fromLoopback.rpc.ts': HANDLER(`['127.0.0.0/8', '::1']`),
            'fromGateway.rpc.ts': HANDLER(`['10.0.0.0/8']`),
            'fromName.rpc.ts': HANDLER(`['localhost']`),
            // 54.29 — a proxy known by what it sends rather than where it is.
            'fromPod.rpc.ts': HANDLER(
                `(peer, request) => peer.address === '127.0.0.1' && request.headers.get('x-pod') === 'gateway'`,
            ),
            // 54.49 — the lists of the two above, answered as each request asks.
            'fromListed.rpc.ts': HANDLER(`() => ['127.0.0.0/8', '::1']`),
            'fromElsewhere.rpc.ts': HANDLER(`() => ['10.0.0.0/8']`),
        },
        process.env,
        ['--hostname', '127.0.0.1'],
    ))
})

afterAll(() => {
    stop()
    removeTemporaryModules()
})

const asked = (path: string, user?: string, pod?: string) =>
    Bun.fetch(`${base}/${path}`, {
        headers: {
            ...(user === undefined ? {} : { 'x-forwarded-user': user }),
            ...(pod === undefined ? {} : { 'x-pod': pod }),
        },
    })

// THE REVERT: drop the peer check, and Theo is signed in by a header he wrote himself.
test('a header from a trusted proxy signs the caller in, and from anyone else is ignored — 54.28, 54.29', async () => {
    const trusted = await asked('fromLoopback', 'grace')
    expect([trusted.status, await trusted.json()]).toEqual([200, 'grace'])
    const forged = await asked('fromGateway', 'theo')
    expect(forged.status).toBe(401)
})

// THE REVERT: drop the `.then(entered)` arm, reading the promise as the answer; Grace is 401.
test('a proxy listed by its host name signs the caller in — 54.46', async () => {
    const named = await asked('fromName', 'grace')
    expect([named.status, await named.json()]).toEqual([200, 'grace'])
})

test('a trusted proxy naming nobody leaves the caller as they came — 54.30', async () => {
    expect((await asked('fromLoopback')).status).toBe(401)
    expect((await asked('fromLoopback', '')).status).toBe(401)
})

test('a caller a proxy names is signed in for the request alone, with no cookie sealed — 54.30', async () => {
    const answer = await asked('fromLoopback', 'grace')
    expect(answer.headers.get('set-cookie') ?? '').not.toContain(
        'abide-principal',
    )
})

// THE REVERT: have `proxyCheck` answer `() => false` for a predicate; no peer is a proxy, and the
// pod's caller is 401 too.
test('a predicate decides which peer is a proxy, handed the peer and the request — 54.29', async () => {
    const pod = await asked('fromPod', 'grace', 'gateway')
    const other = await asked('fromPod', 'theo', 'elsewhere')
    expect([pod.status, await pod.json(), other.status]).toEqual([
        200,
        'grace',
        401,
    ])
})

// THE REVERT: hand a function's answer on as it is, a list and all; Theo's forged header signs him in.
test('a function answering a list of proxies trusts those alone — 54.49', async () => {
    const trusted = await asked('fromListed', 'grace')
    expect([trusted.status, await trusted.json()]).toEqual([200, 'grace'])
    expect((await asked('fromElsewhere', 'theo')).status).toBe(401)
})

// 26.27 — `principal.presume`: one request signed in with no cookie, through `onPrincipal`, driven
// through the whole request path of an app booted in this process.

import { afterAll, expect, test } from 'bun:test'

import { onPrincipal, principal, rpc } from '#server'

import { inMemoryApp } from './inMemoryApp.ts'

const unfile = onPrincipal((claims) => ({
    name: `${(claims as { name: string }).name} (resolved)`,
}))

afterAll(() => {
    unfile()
})

const whoami = rpc(async () => {
    const before = await principal.authenticated
    await principal.presume({ name: 'grace' })
    return {
        before,
        after: await principal.authenticated,
        name: (await principal.resolved).name,
    }
})

const app = await inMemoryApp({ 'whoami.server.ts': { default: whoami } })

// THE REVERT: drop `principalMembers().document.set` from `presume` in `#server/principal.ts`; the
// members read before it stand at what they read, and `after` is `false`, `name` undefined.
test('principal.presume signs one request in through onPrincipal, a member read before it included — 26.27', async () => {
    const answer = await app.fetch(new Request('http://app.invalid/whoami'))
    expect({
        body: await answer.json(),
        sealed: answer.headers.get('set-cookie') ?? '',
        said: answer.headers.get('abide-principal'),
    }).toEqual({
        body: { before: false, after: true, name: 'grace (resolved)' },
        sealed: expect.not.stringContaining('abide-principal'),
        said: null,
    })
})

test('principal.presume throws outside a request — 26.27, 22.1', async () => {
    await expect(principal.presume({ name: 'grace' })).rejects.toThrow(
        'RULEBOOK 22.1',
    )
})

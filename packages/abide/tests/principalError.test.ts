// 26.3, 26.23 — `principal.error` IS READ AS A VALUE: the refusal a failed `onPrincipal` or a refused
// load left, as the Problem Details it crosses a wire as (15.21). A `Failed` cannot be a reactive's
// value, since a body returning one refuses (15.5) — nor can anything `isFailed` takes for one — so
// reading the member threw the very refusal it held. THE REVERT: hand the
// document the `Failed` itself in `documentOf`'s catch; `await principal.error` rejects, and
// `read` is `threw: the directory is down`.

import { afterAll, expect, test } from 'bun:test'

import { onPrincipal, principal, refuse, rpc } from '#server'

import { inMemoryApp } from './inMemoryApp.ts'

const unfile = onPrincipal(() => {
    throw refuse(503, 'the directory is down')
})

afterAll(() => {
    unfile()
})

const whoami = rpc(async () => {
    await principal.presume({ name: 'grace' })
    try {
        return { read: await principal.error }
    } catch (thrown) {
        return { read: `threw: ${(thrown as Error).message}` }
    }
})

const app = await inMemoryApp({ 'whoami.rpc.ts': { default: whoami } })

test('a failed onPrincipal leaves principal.error readable as its fields — 26.3', async () => {
    const answer = await app.fetch(new Request('http://app.invalid/whoami'))
    expect(await answer.json()).toEqual({
        read: {
            type: 'about:blank',
            title: 'Service Unavailable',
            status: 503,
            detail: 'the directory is down',
        },
    })
})

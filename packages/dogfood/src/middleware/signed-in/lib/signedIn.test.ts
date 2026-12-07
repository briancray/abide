import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

import load from '../load.rpc.ts'

test('a caller signed in is let through — 54.1', async () => {
    await using app = await createApp()
    const value = await app.run(async () => await load(), {
        principal: { id: '2' },
    })
    expect(value).toBe('loaded')
})

// THE REVERT: drop `signedIn` from the handler's `middleware` and it answers 200.
test('a caller nobody signed in is refused 401 — 54.1', async () => {
    await using app = await createApp()
    const answer = await app.fetch(
        new Request('http://docs.invalid/middleware/signed-in/load'),
    )
    // The status `onRefusal` reads in the browser, from a call nobody caught.
    expect(answer.status).toBe(401)
})

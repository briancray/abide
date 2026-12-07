import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// Run from the app's own directory: `createApp` finds the app there.
// THE REVERT: run it from the repository root and `createApp` boots no app with this handler: 404.
test('a handler answers in process as it does on the wire — 42.5', async () => {
    await using app = await createApp()
    const answer = await app.fetch(
        new Request('http://docs.invalid/app/create-app/load'),
    )
    expect(answer.status).toBe(200)
    expect(await answer.json()).toBe('loaded')
})

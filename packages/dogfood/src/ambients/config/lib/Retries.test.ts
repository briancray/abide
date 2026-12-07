import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// The docs app's `.env` sets RETRIES=5.
// THE REVERT: drop RETRIES from `.env` and the answer is `{ retries: 3 }`.
test('the environment overrides the default, coerced to its type — 27.8', async () => {
    await using app = await createApp()
    const answer = await app.fetch(
        new Request('http://docs.invalid/app/on-config/load'),
    )
    expect(await answer.json()).toEqual({ retries: 5 })
})

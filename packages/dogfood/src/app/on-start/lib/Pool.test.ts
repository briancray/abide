import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// THE REVERT: connect after `await start()` and `connectedAt` is later than `upAt`.
test('the pool is connected before the first request is answered — 37.4', async () => {
    await using app = await createApp()
    const answer = await app.fetch(
        new Request('http://docs.invalid/app/on-start/load'),
    )
    const { connectedAt, upAt } = await answer.json()
    expect(connectedAt).not.toBe('')
    expect(connectedAt <= upAt).toBe(true)
})

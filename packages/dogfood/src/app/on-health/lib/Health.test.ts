import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// THE REVERT: drop the `onHealth` this page's `<script server>` files, and `database` is undefined.
test('the health check carries the database beside the baseline — 25.2', async () => {
    await using app = await createApp()
    const answer = await app.fetch(
        new Request('http://docs.invalid/__abide/health'),
    )
    const account = await answer.json()
    expect(account.database).toBe('connected')
    expect(typeof account.startedAt).toBe('string')
})

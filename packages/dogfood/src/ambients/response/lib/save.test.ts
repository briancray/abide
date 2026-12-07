import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// THE REVERT: drop `response().status = 201` and the answer is a 200.
test('a status and a header written through response ride the answer — 16.13', async () => {
    await using app = await createApp()
    const answer = await app.fetch(
        new Request('http://docs.invalid/ambients/response/save', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text: 'Item 1' }),
        }),
    )
    expect(answer.status).toBe(201)
    const { id } = await answer.json()
    expect(answer.headers.get('location')).toBe(`/items/${id}`)
})

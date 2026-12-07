import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

const ORIGIN = 'http://docs.invalid'

// 30.3 — ONE FILE ANSWERS FOR EVERY ADDRESS ITS SEGMENT TAKES, reading the part as `id`. THE REVERT:
// name the file `items/1.abide` — `/pages/routes/items/42` is a 404.
test('one file answers for every id, reading it from the address — 30.3', async () => {
    await using app = await createApp()
    for (const id of ['1', '42']) {
        const answer = await app.fetch(
            new Request(`${ORIGIN}/pages/routes/items/${id}`),
        )
        expect(answer.status).toBe(200)
        expect(await answer.text()).toContain(`<p>id: ${id}</p>`)
    }
})

// 30.35 — A MATCHER TURNS A PART AWAY, and no file answers it. THE REVERT: drop `=ID` from the file's
// name — `/pages/routes/numbered/a` answers 200.
test('a matcher takes a number and turns a name away — 30.35', async () => {
    await using app = await createApp()
    const taken = await app.fetch(
        new Request(`${ORIGIN}/pages/routes/numbered/7`),
    )
    expect(taken.status).toBe(200)
    await taken.body?.cancel()
    const refused = await app.fetch(
        new Request(`${ORIGIN}/pages/routes/numbered/a`),
    )
    expect(refused.status).toBe(404)
    await refused.body?.cancel()
})

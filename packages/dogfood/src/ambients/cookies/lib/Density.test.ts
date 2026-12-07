import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// The page the example is shown on, rendered by the server for a browser holding the cookie.
// THE REVERT: read `'comfortable'` in place of `cookies().get('density')` and the page paints
// `Density: comfortable`.
test('the server paints the density the cookie holds — 22.2', async () => {
    await using app = await createApp()
    const request = new Request('http://docs.invalid/ambients/cookies', {
        headers: { cookie: 'density=compact' },
    })
    const page = await (await app.fetch(request)).text()
    expect(page).toMatch(/Density: (<!--[^>]*-->)*compact/)
})

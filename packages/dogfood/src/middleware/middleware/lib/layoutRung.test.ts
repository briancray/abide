import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// The section is `/middleware/private`, its layout filing `ownersOnly`; the sign-in is
// `/ambients/principal`'s.
const signedInAs = async (
    app: { fetch: (request: Request) => Promise<Response> },
    id: string,
) => {
    const answer = await app.fetch(
        new Request('http://docs.invalid/ambients/principal/signIn', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id }),
        }),
    )
    return answer.headers.getSetCookie()[0]?.split(';')[0] ?? ''
}

// THE REVERT: drop `middleware(ownersOnly)` from the section's layout and both answer 200.
test('a page is refused as a page, a handler as Problem Details — 37.14', async () => {
    await using app = await createApp()
    const cookie = await signedInAs(app, '2')
    const ask = (path: string) =>
        app.fetch(
            new Request(`http://docs.invalid${path}`, { headers: { cookie } }),
        )

    const page = await ask('/middleware/private')
    expect(page.status).toBe(403)
    expect(await page.text()).toContain('Refused')

    const handler = await ask('/middleware/private/load')
    expect(handler.status).toBe(403)
    expect(handler.headers.get('content-type')).toStartWith(
        'application/problem+json',
    )
})

test('a caller the rung admits is let through to both — 37.2', async () => {
    await using app = await createApp()
    const cookie = await signedInAs(app, '1')
    const ask = (path: string) =>
        app.fetch(
            new Request(`http://docs.invalid${path}`, { headers: { cookie } }),
        )

    expect((await ask('/middleware/private')).status).toBe(200)
    expect(await (await ask('/middleware/private/load')).json()).toEqual([
        'Item 1',
        'Item 2',
    ])
})

// 26.51-26.54 — A LOGIN THROUGH ANOTHER SITE IN A REAL BROWSER: a link pressed, the provider's page on its
// own origin, and back. What only a browser decides is whether the cookie comes back with the answer.

import { expect, test } from '@playwright/test'
import type { Server } from 'bun'

import { BARE_LAYOUT } from '../bench/BARE_LAYOUT.ts'
import { servedForSuite } from './servedFixture.ts'

const provider: Server<undefined> = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request) {
        const { pathname, searchParams } = new URL(request.url)
        if (pathname === '/token')
            return Response.json({ access_token: 'access-1' })
        const back = new URL(searchParams.get('redirect_uri') ?? '')
        back.searchParams.set('state', searchParams.get('state') ?? '')
        back.searchParams.set('code', 'code-1')
        return new Response(
            `<!doctype html><a href="${back.href.replaceAll('&', '&amp;')}">allow</a>`,
            { headers: { 'content-type': 'text/html' } },
        )
    },
})

test.afterAll(() => provider.stop(true))

const LOGIN = `import { login } from '@abide/abide/server'

export const LOGIN = login.oauth({
    authorize: '${provider.url.origin}/authorize',
    token: '${provider.url.origin}/token',
    clientId: 'client-1',
    redirectUri: '/answered',
    identify: () => ({ sub: 'person-1' }),
})
`

const served = servedForSuite(
    'login',
    {
        'layout.abide': BARE_LAYOUT,
        'index.abide': `<script>
import { principal } from '@abide/abide'
</script>
<main>
    <p id="who">{principal.authenticated ? String(principal.resolved.sub) : 'nobody'}</p>
    <a href="/begin?returnTo=/%3Fback=1">log in</a>
</main>`,
        'lib/LOGIN.ts': LOGIN,
        'begin.rpc.ts': `import { rpc } from '@abide/abide/server'
import { LOGIN } from './lib/LOGIN.ts'

export default rpc(({ returnTo }: { returnTo?: string }) => LOGIN.start({ returnTo }))
`,
        'answered.rpc.ts': `import { principal } from '@abide/abide'
import { type LoginAnswer, response, rpc } from '@abide/abide/server'
import { LOGIN } from './lib/LOGIN.ts'

export default rpc(async (answer: LoginAnswer) => {
    const { claims, returnTo } = await LOGIN.finish(answer)
    await principal.set(claims)
    return response.redirect(returnTo, 303)
})
`,
    },
    { ABIDE_PRINCIPAL_SECRET: 'login-secret' },
)

// THE REVERT: keep the pending login as `SameSite=Strict`, and the answer is refused as stale.
test('a link pressed signs the person in and returns them — 26.51, 26.52, 26.54', async ({
    page,
}) => {
    await page.goto(served.base)
    await expect(page.locator('#who')).toHaveText('nobody')
    await page.getByRole('link', { name: 'log in' }).click()
    await expect(page).toHaveURL(/\/authorize\?/)
    await page.getByRole('link', { name: 'allow' }).click()
    await expect(page.locator('#who')).toHaveText('person-1')
    expect(new URL(page.url()).search).toBe('?back=1')
})

// 26.24 — A SIGN-IN IN ONE TAB REACHES EVERY TAB OF THE BROWSER: the tab whose call signed in refreshes
// everything it reads on the answer's `abide-principal`, and tells the others over a
// `BroadcastChannel`, each refreshing from the cookie they share — its principal, and a `load` that
// never names the sign-in, painted settled by the server. Pressed on `/ambients/principal`'s sign-in
// example. THE REVERTS: drop the `postMessage` in `principalRotated`, and the second tab's button
// still reads `signIn(…)`; drop `refreshCallerHeld()` from `rotated`, and the first tab's does; drop
// `answeredAtOnce()` from `answerOf`, and Secret still reads `owners only` where User 1, an owner,
// signed in.
import { expect, type Page, test } from '@playwright/test'

import { underMount } from './underMount.ts'

const PAGE = '/ambients/principal'

test('a sign-in in one tab reaches the other tabs of the browser — 26.24', async ({
    browser,
}) => {
    const context = await browser.newContext()
    const first = await context.newPage()
    const second = await context.newPage()
    await first.goto(underMount(PAGE), { waitUntil: 'networkidle' })
    await second.goto(underMount(PAGE), { waitUntil: 'networkidle' })
    // The example's one button, which reads which side of a sign-in the tab is on.
    const button = (page: Page) =>
        page.getByRole('button', { name: /^(signIn\(|signOut\(\))/ })
    const secret = second.getByText(/^Secret: /)
    await expect(button(second)).toHaveText("signIn({ id: '1' })")
    await expect(secret).toHaveText('Secret: owners only')
    await button(first).click()
    await expect(button(first)).toHaveText('signOut()')
    await expect(button(second)).toHaveText('signOut()')
    await expect(secret).toHaveText('Secret: Secret 1')
    await button(first).click()
    await expect(button(second)).toHaveText("signIn({ id: '1' })")
    await expect(secret).toHaveText('Secret: owners only')
    await context.close()
})

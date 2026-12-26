// 26.61-26.65 — A PASSKEY IN A REAL BROWSER, pressed on `/ambients/passkey`'s example, by the authenticator
// chromium carries for tests: `navigator.credentials` runs, and the server verifies what it answers.
import { expect, test } from '@playwright/test'

import { underMount } from './underMount.ts'

// THE REVERT: send `rpId` as another domain, and Last reads the browser's own refusal.
test('a passkey made on the page signs its owner in — 26.62, 26.63', async ({
    page,
}) => {
    const devtools = await page.context().newCDPSession(page)
    await devtools.send('WebAuthn.enable')
    const { authenticatorId } = await devtools.send(
        'WebAuthn.addVirtualAuthenticator',
        {
            options: {
                protocol: 'ctap2',
                transport: 'internal',
                hasResidentKey: true,
                hasUserVerification: true,
                isUserVerified: true,
                automaticPresenceSimulation: true,
            },
        },
    )
    await page.goto(underMount('/ambients/passkey'), {
        waitUntil: 'networkidle',
    })
    const last = page.getByText(/^Last: /)
    const signedIn = page.getByText(/^Signed in: /)
    await page.getByRole('button', { name: 'passkey.create(…)' }).click()
    await expect(last).toHaveText('Last: passkey kept')
    await expect(signedIn).toHaveText('Signed in: nobody')
    // Twice, so the counter the first kept is the one the second has to pass.
    for (let time = 0; time < 2; time++) {
        await page.getByRole('button', { name: 'passkey.sign()' }).click()
        await expect(signedIn).toHaveText('Signed in: User 1')
        await expect(last).toHaveText('Last: passkey verified')
        await page.getByRole('button', { name: 'signOut()' }).click()
        await expect(signedIn).toHaveText('Signed in: nobody')
    }
    // A person who is not verified is the browser's own refusal, shown as it wrote it.
    await devtools.send('WebAuthn.setUserVerified', {
        authenticatorId,
        isUserVerified: false,
    })
    await page.getByRole('button', { name: 'passkey.sign()' }).click()
    await expect(last).toContainText('not allowed')
    await expect(signedIn).toHaveText('Signed in: nobody')
})

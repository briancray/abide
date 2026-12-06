// THE PROMPT AT THE TOP OF EVERY PAGE (`Ask.abide`), as a reader meets it unpaired: its key, the
// label the server wrote for that key, the palette it opens, and the pairing steps it shows where
// nothing in the docs matches.

import { expect, test } from '@playwright/test'

import { underMount } from './underMount.ts'

// 53.3, 53.11 — the label is the platform's and the key is the one it names. THE REVERT: bind
// `meta+k` in place of `mod+k`, and Ctrl+K on this Linux-agented page leaves the palette shut.
test('the prompt’s key is the one its label names, and a search nothing matches pairs — 53.41', async ({
    browser,
}) => {
    const context = await browser.newContext({
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
    })
    const page = await context.newPage()
    await page.goto(underMount('/reactive/reactive'), {
        waitUntil: 'networkidle',
    })
    await expect(page.locator('.ask kbd')).toHaveText('Ctrl+K')
    await expect(page.locator('.omnibar')).toBeHidden()
    await page.locator('main').click()
    await page.keyboard.press('Control+k')
    await expect(page.locator('.omnibar')).toBeVisible()
    await page.keyboard.type('watch')
    await expect(
        page.locator('.omnibar [data-command-palette-label]').first(),
    ).toHaveText('watch')
    await page.keyboard.type(' zzqx')
    const pairing = page.locator('.omnibar [data-step]')
    await expect(pairing).toHaveAttribute('data-step', 'click')
    await expect(pairing.locator('[data-pairing=command]')).toContainText(
        'bunx @abide/bridge@',
    )
    await expect(pairing.locator('[data-pairing=pair]')).toHaveText(
        'Pair with a click',
    )
    await context.close()
})

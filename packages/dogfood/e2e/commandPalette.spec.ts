// 51.65, 51.68, 51.69 — THE PALETTE IN A BROWSER: its key opens it over the page with focus in its
// input, Enter runs the command once it has shut, and Escape shuts it — each handing focus back to
// what had it when it opened, which is the native modal's to do and no emulator does.
//
// THE REVERT: swallow Escape in the input (51.69) — the dialog stays open.
import { expect, test } from '@playwright/test'

import { modOf } from './modOf.ts'
import { underMount } from './underMount.ts'

test('a key opens the palette, Enter runs a command, Escape shuts it, and focus comes back — 51.65, 51.68, 51.69', async ({
    page,
}) => {
    await page.goto(underMount('/behaviors/command-palette'), {
        waitUntil: 'networkidle',
    })
    const mod = await modOf(page)
    const opener = page.getByRole('button', { name: 'open = true' }).first()
    await opener.focus()
    await page.keyboard.press(`${mod}+j`)
    const dialog = page.locator('dialog[aria-label="Jump anywhere"]')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('combobox')).toBeFocused()
    await page.keyboard.type('good')
    await expect(dialog.getByRole('option')).toHaveText(['Say goodbye'])
    await page.keyboard.press('Enter')
    await expect(dialog).toBeHidden()
    await expect(
        page
            .locator('section')
            .filter({ has: dialog })
            .last()
            .getByRole('paragraph')
            .filter({ hasText: /^Ran: Say goodbye$/ }),
    ).toBeVisible()
    await expect(opener).toBeFocused()

    await page.keyboard.press(`${mod}+j`)
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('option')).toHaveCount(2)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(opener).toBeFocused()
})

// 35.20, 35.21, 35.23 — WHAT A PAGE FILLS INTO A HOST IS ADOPTED WHERE THE SERVER WROTE IT AND MOVED
// INTO THE HOST: on a direct hit hydration finds the hidden buttons where the page wrote them, with
// no warning that the client and the server disagree, and the browser moves them into Host, in the
// order they were written, and shows them. A DOM emulator hydrates nothing the server wrote, so this
// is where the adoption itself is read.
//
// THE REVERT: drop the move from `outlet.into`'s binding, and Button 1 stays hidden below Host.
import { expect, test } from '@playwright/test'

import { underMount } from './underMount.ts'

test('what fills a host moves into it on a direct hit, with no hydration warning — 35.21', async ({
    page,
}) => {
    const mismatches: string[] = []
    page.on('console', (message) => {
        if (message.text().includes('abide:hydrate'))
            mismatches.push(message.text())
    })
    await page.goto(underMount('/behaviors/outlet'), {
        waitUntil: 'networkidle',
    })
    // The section the heading opens, and not the page's own around it.
    const host = page
        .getByRole('heading', { name: 'Leave a place for the page to fill' })
        .locator('xpath=ancestor::section[1]')
        .locator('p', { hasText: 'Host:' })
    await expect(host.getByRole('button')).toHaveText(['Button 1', 'Button 2'])
    await expect(host.getByRole('button', { name: 'Button 1' })).toBeVisible()
    expect(mismatches).toEqual([])
})

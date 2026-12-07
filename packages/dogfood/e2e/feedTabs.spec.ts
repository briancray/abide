// 18.11 — A WRITE ONE TAB MAKES REACHES THE OTHER TABS: `seats` is a value a `GET` serves, a
// `PATCH` writes it on the server, and every subscriber is sent what the patch wrote.
//
// THE REVERT: skip sending a patch to a subscription; the other tab keeps the old Seats.
import { expect, test } from '@playwright/test'

import { underMount } from './underMount.ts'

// The rpc page's `methods` example, served by the docs app (40.26).
const PAGE = '/handlers/rpc'

test('a patch one tab writes reaches the other tab — 18.11', async ({
    browser,
}) => {
    const context = await browser.newContext()
    const first = await context.newPage()
    const second = await context.newPage()
    const errors: string[] = []
    for (const page of [first, second])
        page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await first.goto(underMount(PAGE), { waitUntil: 'networkidle' })
    await second.goto(underMount(PAGE), { waitUntil: 'networkidle' })
    const seats = (page: typeof first) =>
        page
            .locator('p', { hasText: /^Seats: \d+$/ })
            .first()
            .innerText()
    const before = await seats(second)
    await first.getByRole('button', { name: 'seats.patch' }).click()
    await expect.poll(() => seats(first)).not.toBe(before)
    await expect.poll(() => seats(second)).toBe(await seats(first))
    expect(errors).toEqual([])
    await context.close()
})

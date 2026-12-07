// 50.69 — A CLOSED NOTICE STAYS CLOSED ON THE NEXT VISIT: the list's `store` is a cookie, so the close
// outlives the page, and the same notice notified again on a fresh load is left out. A DOM emulator
// keeps no cookie across a load, so this is where the visit itself is read.
//
// THE REVERT: build the banner without its `store`, and Item 1 shows again after the reload.
import { expect, test } from '@playwright/test'

import { underMount } from './underMount.ts'

test('a closed notice stays closed on the next visit — 50.69', async ({
    page,
}) => {
    await page.goto(underMount('/behaviors/notices'), {
        waitUntil: 'networkidle',
    })
    // The section the heading opens, and not the page's own around it.
    const example = () =>
        page
            .getByRole('heading', {
                name: 'Keep a closed notice closed with store',
            })
            .locator('xpath=ancestor::section[1]')
    const notify = () =>
        example().getByRole('button', { name: "banner.notify('Item 1')" })
    const banner = () =>
        example().getByRole('status', { name: 'Announcements' })

    await notify().click()
    await expect(banner().getByRole('listitem')).toHaveCount(1)
    await banner().getByRole('listitem').getByRole('button').click()
    await expect(banner().getByRole('listitem')).toHaveCount(0)

    // Read once, inside the three seconds a notice shows for: a retrying read would pass on the
    // notice leaving by its timeout.
    await page.reload({ waitUntil: 'networkidle' })
    await notify().click()
    await page.waitForTimeout(500)
    expect(await banner().locator('li').count()).toBe(0)
})

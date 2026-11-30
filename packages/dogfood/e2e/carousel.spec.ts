// 53.63, 53.64 — A CAROUSEL INSIDE ANOTHER'S ITEM KEEPS ITS OWN PLACE: stepping the photos leaves the
// trips where they are, and stepping the trips leaves the photos on the one they were left at.
//
// THE REVERT: give every trip the one `carousel` in NestSlides, and Coast's photos stay at 0 where they
// step; drop `overscroll-x-contain`, and the wheel past Desert's last photo moves the trips to Alps.
import { expect, test } from '@playwright/test'

function underMount(address: string): string {
    const base = test.info().project.use.baseURL ?? ''
    return `${base.endsWith('/') ? base : `${base}/`}${address}`
}

test('a carousel nested in a slide and the one around it step apart — 53.63, 53.64', async ({
    page,
}) => {
    await page.goto(underMount('headless/carousel'), {
        waitUntil: 'networkidle',
    })
    const frame = page
        .locator('.result')
        .filter({ has: page.getByLabel('Trips', { exact: true }) })
    await frame.scrollIntoViewIfNeeded()
    const status = frame.locator('.status')
    const left = (name: string) =>
        frame
            .getByRole('region', { name, exact: true })
            .evaluate((host) => Math.round(host.scrollLeft))
    // Read until it stops moving: a smooth scroll is on its way after a click.
    const settled = async (name: string): Promise<number> => {
        let before = -1
        await expect
            .poll(
                async () => {
                    const was = before
                    before = await left(name)
                    return before === was
                },
                { intervals: [150] },
            )
            .toBe(true)
        return before
    }

    await frame.getByLabel('Next Coast photo').click()
    await expect(frame.locator('strong').first()).toHaveText(
        'Coast: Lighthouse',
    )
    const coast = await settled('Coast')
    expect(coast).toBeGreaterThan(0)
    expect(await left('Trips')).toBe(0)
    await expect(status).toHaveText('Current: Coast')
    await expect(frame.locator('strong').nth(1)).toHaveText('Desert: Canyon')

    await frame.getByRole('button', { name: 'Next trip' }).click()
    await expect(status).toHaveText('Current: Desert')
    expect(await settled('Trips')).toBeGreaterThan(0)
    expect(await left('Coast')).toBe(coast)
    expect(await left('Desert')).toBe(0)

    // A wheel past the last photo stays with the photos.
    const desert = frame.getByRole('region', { name: 'Desert', exact: true })
    await desert.hover()
    for (let step = 0; step < 6; step++) {
        await page.mouse.wheel(900, 0)
        await settled('Desert')
    }
    await expect(frame.locator('strong').nth(1)).toHaveText('Desert: Oasis')
    await expect(status).toHaveText('Current: Desert')

    await frame.getByRole('button', { name: 'Previous trip' }).click()
    await expect(status).toHaveText('Current: Coast')
    await settled('Trips')
    expect(await left('Coast')).toBe(coast)
    await expect(frame.locator('strong').first()).toHaveText(
        'Coast: Lighthouse',
    )
})

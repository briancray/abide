// 51.58, 51.59, 51.64, 51.95, 51.96, 51.166 — A GRID MEASURED IN A REAL BROWSER: the docs' grid lays its
// items out with CSS alone, and `virtualList` makes only the rows in view and derives how many a row
// holds from the layout; the docs' list by letter jumps. The emulator lays nothing out, so this is
// where layout is real.
//
// THE REVERT: take one item a row whatever the host's width, and the grid makes a column's worth of
// items, packed by CSS into a few rows that leave the rest of the view empty.
import { expect, test } from '@playwright/test'

import { underMount } from './underMount.ts'

test('a grid of three thousand items makes only the rows in view, and a list jumps by letter — 51.58, 51.59, 51.64, 51.95, 51.96, 51.166', async ({
    page,
}) => {
    await page.goto(underMount('/behaviors/virtual-list'), {
        waitUntil: 'networkidle',
    })
    const frame = page
        .locator('.result')
        .filter({ has: page.getByLabel('Grid', { exact: true }) })
    await frame.scrollIntoViewIfNeeded()
    const items = frame.locator('[data-index]')
    // Measured: a screenful of rows, each holding what fits across the grid.
    await expect.poll(async () => await items.count()).toBeLessThan(200)
    const made = await items.count()
    expect(made).toBeGreaterThan(6)
    const tops = await items.evaluateAll((each) =>
        each.slice(0, 2).map((item) => item.getBoundingClientRect().top),
    )
    // The first two items share a row: the grid's columns, not one a row.
    expect(tops[0]).toBe(tops[1])
    const scroller = frame.locator('.overflow-auto')
    // What is made fills the view: as many items as its rows of columns hold, not one a row.
    const covered = await scroller.evaluate((element) => {
        const bottom = element.getBoundingClientRect().bottom
        const made = [...element.querySelectorAll('[data-index]')]
        const last = made.at(-1)?.getBoundingClientRect().bottom ?? 0
        return last >= bottom
    })
    expect(covered).toBe(true)
    // A jump to D brings the first D name to the top, and marks D current.
    const letters = page
        .locator('section')
        .filter({ has: page.getByRole('heading', { name: 'Jump by letter' }) })
        .last()
        .locator('.result')
    await letters.scrollIntoViewIfNeeded()
    await letters.getByRole('button', { name: 'D', exact: true }).click()
    await expect(
        letters.getByRole('button', { name: 'D', exact: true }),
    ).toHaveAttribute('aria-current', 'true')
    const firstInView = await letters
        .locator('.overflow-auto')
        .evaluate((element) => {
            const top = element.getBoundingClientRect().top
            for (const item of element.querySelectorAll('[data-index]'))
                if (item.getBoundingClientRect().bottom > top + 1)
                    return item.textContent?.trim() ?? ''
            return ''
        })
    expect(firstInView.startsWith('D')).toBe(true)
    // Q has no name, and its jump is disabled.
    await expect(
        letters.getByRole('button', { name: 'Q', exact: true }),
    ).toBeDisabled()
})

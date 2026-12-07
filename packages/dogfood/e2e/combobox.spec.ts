// 51.57 — A COMBOBOX'S LIST OPENS IN THE TOP LAYER, so a box that clips its input does not clip the
// list: the list reaches past the box, and the point at an option's center is that option.
//
// THE REVERT: drop `popover` from the popup's binding and its `popover` attribute — the list stays
// in the box's flow, cut off at its bottom edge, and the point lands on what is under the box.
import { expect, test } from '@playwright/test'

import { underMount } from './underMount.ts'

test('a combobox in a box that clips it opens its list past the box — 51.57', async ({
    page,
}) => {
    await page.goto(underMount('/behaviors/combobox'), {
        waitUntil: 'networkidle',
    })
    const input = page.locator('#clipped')
    await input.scrollIntoViewIfNeeded()
    await input.click()
    await input.pressSequentially('a')
    const option = page.locator('#clipped-listbox [role=option]').last()
    await expect(option).toBeVisible()
    const box = page.locator('#clipped').locator('xpath=ancestor::div[2]')
    const clip = (await box.boundingBox()) as { y: number; height: number }
    // The list is placed again before the frame its options grow it in is painted (50.26): read it once it has.
    await expect
        .poll(() =>
            option.evaluate((element) => {
                const at = element.getBoundingClientRect()
                const hit = document.elementFromPoint(
                    at.x + at.width / 2,
                    at.y + at.height / 2,
                )
                return {
                    bottom: at.bottom,
                    hit: hit?.closest('[role=option]') === element,
                }
            }),
        )
        .toEqual({ bottom: expect.any(Number), hit: true })
    const listed = await option.evaluate(
        (element) => element.getBoundingClientRect().bottom,
    )
    expect(listed).toBeGreaterThan(clip.y + clip.height)
})

// 51.92 — ONE PRESS IS ONE GESTURE: the mousedown that focuses the field and the click that follows
// open the list once, and a second press shuts it. THE REVERT: open on the input's mousedown as well as
// toggling on its click — the click shuts what the mousedown opened, and the list never shows.
test('a press on the field opens its list once, and a second press shuts it — 51.92', async ({
    page,
}) => {
    await page.goto(underMount('/behaviors/combobox'), {
        waitUntil: 'networkidle',
    })
    const input = page.locator('#fruit')
    await input.scrollIntoViewIfNeeded()
    const options = page.locator('#fruit-listbox [role=option]')
    await input.click()
    await expect(options).toHaveCount(3)
    await page.waitForTimeout(200)
    await expect(options).toHaveCount(3)
    await expect(input).toBeFocused()
    await input.click()
    await expect(options).toHaveCount(0)
})

// 51.215 — A GROUP DRAWN AS A FLYOUT is CSS keyed on the group's `data-active`: its options show
// while it holds the active one, beside the list rather than under it, and stepping into the next
// group shuts the last. THE REVERT: drop `data-active` from the group part — no flyout ever opens,
// and the active option is hidden.
test('a group drawn as a flyout shows its options only while it holds the active one — 51.215', async ({
    page,
}) => {
    await page.goto(underMount('/behaviors/combobox'), {
        waitUntil: 'networkidle',
    })
    const input = page.locator('#flyout')
    await input.scrollIntoViewIfNeeded()
    await input.click()
    const option = (name: string) =>
        page.locator('#flyout-listbox [role=option]', { hasText: name })
    const heading = (name: string) =>
        page.locator('#flyout-listbox [data-combobox-group-heading]', {
            hasText: name,
        })
    await expect(option('Apple')).toBeVisible()
    await expect(option('Carrot')).toBeHidden()
    const list = (await heading('Fruit').boundingBox()) as {
        x: number
        width: number
    }
    const flyout = (await option('Apple').boundingBox()) as {
        x: number
    }
    expect(flyout.x).toBeGreaterThanOrEqual(list.x + list.width)
    await input.press('ArrowDown')
    await input.press('ArrowDown')
    await expect(option('Carrot')).toBeVisible()
    await expect(option('Apple')).toBeHidden()
    await heading('Grain').hover()
    await expect(option('Rice')).toBeVisible()
    await expect(option('Carrot')).toBeHidden()
})

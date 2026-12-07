// 43.13 — A LAYER IS PRICED AS A SHARE OF THE OP: `/harness/engine/trace-op`'s example sorts five
// thousand items inside a `performance.measure` named `sort`, and a press is traced in Chromium.
//
// THE REVERT: drop the `sort` measure from `firstFive.ts`, and `shares` throws naming the layer it
// cannot find.
import { shares, traceOp } from '@abide/harness/engine'
import { expect, test } from '@playwright/test'

import { underMount } from './underMount.ts'

test.skip(({ browserName }) => browserName !== 'chromium', 'CDP is Chromium')

test('the sort is a share of the press — 43.13', async ({ page }) => {
    await page.goto(underMount('/harness/engine/trace-op'), {
        waitUntil: 'networkidle',
    })
    const trace = await traceOp(page, 'sort by b', async () => {
        await page.evaluate(async () => {
            performance.mark('press:start')
            for (const button of document.querySelectorAll('button'))
                if (button.textContent?.trim() === "by = 'b'") button.click()
            // Two frames: the press's update, then the paint that shows it.
            await new Promise((done) =>
                requestAnimationFrame(() => requestAnimationFrame(done)),
            )
            performance.measure('press', 'press:start')
        })
    })
    const sort = shares(trace, {
        layer: 'sort',
        of: 'press',
        threshold: 'frame',
    })
    expect(sort.ceilingCpu).toBeGreaterThan(0)
    expect(sort.ceilingCpu).toBeLessThan(1)
})

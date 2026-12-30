// 34.16, 52.137 IN A REAL BROWSER, against a served build: a component only a `.ts` names is in the
// client's build, and a tag draws it once a fence arrives after load.

import { expect, test } from '@playwright/test'

import { BARE_LAYOUT } from '../bench/BARE_LAYOUT.ts'
import { fenceApp } from '../tests/fixtures/fenceApp.ts'
import { servedForSuite } from './servedFixture.ts'

const suite = servedForSuite('fences', {
    'layout.abide': BARE_LAYOUT,
    'index.abide': fenceApp.page,
    ...fenceApp.lib,
})

// THE REVERT: drop `invokeFrom(modules)`, and the metric appended after load is never drawn.
test('a fence arriving after load is drawn by the component its module names — 34.16, 52.137', async ({
    page,
}) => {
    const said: string[] = []
    page.on('pageerror', (thrown) => said.push(thrown.message))
    await page.goto(suite.base)
    await expect(page.locator('b')).toHaveText('HEY')
    await page.click('#more')
    await expect(page.locator('.timeline')).toHaveText('2020: *a*')
    await page.locator('.metric').first().click()
    await expect(page.locator('.metric')).toHaveText([
        'pulse ever 1',
        'steps 2026-01-01 0',
    ])
    await expect(page.locator('.problem')).toHaveCount(2)
    expect(said).toEqual([])
})

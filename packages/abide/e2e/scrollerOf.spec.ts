// 51.61, 51.171 IN A REAL BROWSER, against a served build: what scrolls a list or a page of sections that
// stands in a wrapper scrolling sideways alone. That its `overflow-y` computes to `auto`, and that it is
// as tall as what it holds, are a browser's to say.

import { expect, test } from '@playwright/test'
import type { Subprocess } from 'bun'

import { BARE_LAYOUT } from '../bench/BARE_LAYOUT.ts'
import { servedFixture } from './servedFixture.ts'

// ONE TREE AND ONE SERVER PER PROJECT, for `routing.spec.ts`'s reason.
test.describe.configure({ mode: 'default' })

const LIST = `<script>
import { virtualList } from '@abide/abide'

const ITEMS = Array.from({ length: 5000 }, (_, index) => index)
const list = virtualList({ items: ITEMS, key: (item) => item })
</script>

<main>
    <button id="far" onclick={() => list.scrollTo(4000)}>far</button>
    <div id="frame">
        <div id="wide">
            <div id="list" {...list.host}>
                {#for entry of list.shown key entry.key}
                    <div class="row" {...list.item(entry)}>{entry.index}</div>
                {/for}
            </div>
        </div>
    </div>
</main>

<style>
#far { position: fixed; top: 0; z-index: 1; }
#frame { STYLE }
#wide { overflow-x: auto; }
#list { width: 3000px; }
.row { height: 40px; }
</style>`

const SPY = `<script>
import { scrollSpy } from '@abide/abide'

const ITEMS = [{ id: 'one' }, { id: 'two' }, { id: 'three' }]
const spy = scrollSpy({ items: ITEMS })
</script>

<main>
    <nav {...spy.host}>
        {#for item of ITEMS key item.id}<a {...spy.jump(item)}>{item.id}</a>{/for}
    </nav>
    <div id="wide">
        {#for item of ITEMS key item.id}<section id={item.id}>{item.id}</section>{/for}
    </div>
</main>

<style>
nav { position: fixed; top: 0; }
#wide { overflow-x: auto; }
section { width: 3000px; height: 2000px; }
</style>`

let server: Subprocess | undefined
let base = ''

// Playwright's "no fixtures" spelling — see `routing.spec.ts`.
test.beforeAll(async ({}, testInfo) => {
    ;({ base, server } = await servedFixture(
        `e2e-scroller-of-${testInfo.project.name}`,
        {
            'layout.abide': BARE_LAYOUT,
            'page/index.abide': LIST.replace('STYLE', ''),
            'pane/index.abide': LIST.replace(
                'STYLE',
                'height: 500px; overflow-y: auto;',
            ),
            'spy/index.abide': SPY,
        },
    ))
})

test.afterAll(() => {
    server?.kill()
})

// THE REVERT: drop `isUnbounded` from `scrollerOf`, and every row is made: 5000.
for (const where of ['page', 'pane'])
    test(`a list in a wrapper scrolling sideways makes the rows in view, scrolled by the ${where} — 51.61`, async ({
        page,
    }) => {
        await page.setViewportSize({ width: 1000, height: 800 })
        await page.goto(`${base}/${where}`)
        const rows = page.locator('.row')
        // Measured: the first 40 have given way to the view and what is past it, then rest.
        await page.waitForTimeout(500)
        expect(await rows.count()).toBeLessThan(40)
        expect(await rows.count()).toBeGreaterThan(10)
        await page.click('#far')
        await expect(page.locator('[data-index="4000"]')).toBeInViewport()
        await page.waitForTimeout(200)
        expect(await rows.count()).toBeLessThan(40)
    })

// THE REVERT: drop `isUnbounded` from `scrollerOf`, and the first section stays current.
test('sections in a wrapper scrolling sideways are followed as the page scrolls — 51.171', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1000, height: 800 })
    await page.goto(`${base}/spy`)
    const current = page.locator('nav [data-current]')
    await expect(current).toHaveText('one')
    await page.waitForTimeout(300)
    await page.evaluate(() => scrollTo(0, 2500))
    await expect(current).toHaveText('two')
})

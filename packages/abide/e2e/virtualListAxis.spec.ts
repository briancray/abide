// 51.209 IN A REAL BROWSER, against a served build: a list run across — from either side, in rows of a
// grid, in a wrapper scrolling down alone, scrolled by the window — and one turned while it stands. The
// sign of a right-to-left scroll and what inline padding adds to a scroll width are a browser's to say.

import { expect, type Page, test } from '@playwright/test'
import type { Subprocess } from 'bun'

import { BARE_LAYOUT } from '../bench/BARE_LAYOUT.ts'
import { servedFixture } from './servedFixture.ts'

// ONE TREE AND ONE SERVER PER PROJECT, for `routing.spec.ts`'s reason.
test.describe.configure({ mode: 'default' })

const ACROSS = `<script>
import { reactive, virtualList } from '@abide/abide'

const ITEMS = Array.from({ length: 5000 }, (_, index) => index)
let axis = reactive<'x' | 'y'>('x')
const list = virtualList({ items: ITEMS, key: (item) => item, axis: () => axis })
</script>

<main>
    <button id="far" onclick={() => list.scrollTo(4000)}>far</button>
    <button id="near" onclick={() => list.scrollTo(2000)}>near</button>
    <button id="turn" onclick={() => { axis = axis === 'x' ? 'y' : 'x' }}>turn</button>
    <div id="scroller" dir="DIR">
        <div id="wrap">
            <div id="list" class={axis} {...list.host}>
                {#for entry of list.shown key entry.key}
                    <div class="item" {...list.item(entry)}>{entry.index}</div>
                {/for}
            </div>
        </div>
    </div>
</main>

<style>
:global(body) { margin: 0; }
button { position: fixed; top: 0; left: 300px; z-index: 1; }
#turn { left: 400px; }
#near { left: 500px; }
#list.x { display: flex; width: max-content; gap: 8px; }
#list.y { display: block; }
#list.y .item { width: auto; }
.item { height: 40px; flex: none; }
#list.x .item { width: 60px; }
STYLE
</style>`

const SCROLLER =
    '#scroller { width: 800px; height: 400px; overflow: auto; scroll-padding-inline-start: 20px; }'
const GRID =
    '#list.x { display: grid; grid-auto-flow: column; grid-template-rows: 40px 40px; }'

// A shelf: the item open is wider, and its width animates.
const SIZED = `<script>
import { reactive, virtualList } from '@abide/abide'

const ITEMS = Array.from({ length: 5000 }, (_, index) => ({ id: index }))
let open = reactive(0)
const list = virtualList({
    items: ITEMS,
    axis: 'x',
    size: ({ id }) => (id === open ? 192 : 44),
})
</script>

<main>
    <button id="end" onclick={() => { open = 4990; list.scrollTo(4990) }}>end</button>
    <div id="scroller">
        <div id="list" {...list.host}>
            {#for entry of list.shown key entry.key}
                <div class="item" class:open={entry.item.id === open} {...list.item(entry)}>{entry.index}</div>
            {/for}
        </div>
    </div>
</main>

<style>
#scroller { width: 800px; overflow-x: auto; }
#list { display: flex; width: max-content; gap: 4px; }
.item { width: 44px; height: 100px; flex: none; overflow: hidden; transition: width 300ms; }
.item.open { width: 192px; }
</style>`

let server: Subprocess | undefined
let base = ''

const fixture = (style: string, direction = 'ltr') =>
    ACROSS.replace('DIR', direction).replace('STYLE', style)

// Playwright's "no fixtures" spelling — see `routing.spec.ts`.
test.beforeAll(async ({}, testInfo) => {
    ;({ base, server } = await servedFixture(
        `e2e-virtual-list-axis-${testInfo.project.name}`,
        {
            'layout.abide': BARE_LAYOUT,
            'ltr/index.abide': fixture(SCROLLER),
            'rtl/index.abide': fixture(SCROLLER, 'rtl'),
            'grid/index.abide': fixture(SCROLLER + GRID),
            'wrapped/index.abide': fixture(
                `${SCROLLER}#wrap { width: max-content; overflow-y: auto; }`,
            ),
            'sized/index.abide': SIZED,
            'window/index.abide': fixture(''),
        },
    ))
})

test.afterAll(() => {
    server?.kill()
})

// How far in from the side the list starts at an item stands, and how many stand.
const standing = (page: Page, index: number) =>
    page.evaluate((at) => {
        const item = document.querySelector(`[data-index="${at}"]`)
        const scroller = document.querySelector('#scroller') as HTMLElement
        const box = item?.getBoundingClientRect()
        const within = scroller.getBoundingClientRect()
        return {
            made: document.querySelectorAll('.item').length,
            in:
                box === undefined
                    ? undefined
                    : scroller.dir === 'rtl'
                      ? within.right - box.right
                      : box.left -
                        (scroller.clientWidth === 800 ? within.left : 0),
        }
    }, index)

// THE REVERT, each: drop the sign from `scrollAlong` or from `scrolledIn`, and `rtl` goes elsewhere; drop
// `isUnbounded`'s width, and `wrapped` makes 5000.
for (const where of ['ltr', 'rtl', 'grid', 'wrapped', 'window'])
    test(`a list run across makes the columns in view, and scrolls to one, ${where} — 51.209`, async ({
        page,
    }) => {
        await page.setViewportSize({ width: 1000, height: 600 })
        await page.goto(`${base}/${where}`)
        await page.waitForTimeout(500)
        expect((await standing(page, 0)).made).toBeLessThan(60)
        await page.click('#far')
        await page.waitForTimeout(300)
        const there = await standing(page, 4000)
        expect(there.in).toBeCloseTo(where === 'window' ? 0 : 20, 0)
        expect(there.made).toBeLessThan(60)
        // Back to one, from where it now stands.
        await page.click('#near')
        await page.waitForTimeout(300)
        expect((await standing(page, 2000)).in).toBeCloseTo(
            where === 'window' ? 0 : 20,
            0,
        )
        // As wide as all five thousand would be, but for the gap the last has none of.
        const columns = where === 'grid' ? 2500 : 5000
        const wide = await page.evaluate(
            () => (document.querySelector('#list') as HTMLElement).offsetWidth,
        )
        expect(Math.abs(wide - columns * 68)).toBeLessThan(10)
    })

// THE REVERT: leave the padding of the axis left on the host, and its inline padding is not empty.
test('a list turned while it stands is measured along the other axis — 51.209', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1000, height: 600 })
    await page.goto(`${base}/ltr`)
    await page.waitForTimeout(300)
    await page.click('#far')
    await page.waitForTimeout(200)
    await page.click('#turn')
    await page.waitForTimeout(300)
    const style = await page
        .locator('#list')
        .evaluate((element) => (element as HTMLElement).style.paddingInline)
    expect(style).toBe('')
    await page.click('#far')
    await page.waitForTimeout(300)
    const top = await page.evaluate(
        () =>
            (document
                .querySelector('[data-index="4000"]')
                ?.getBoundingClientRect().top ?? Number.NaN) -
            (
                document.querySelector('#scroller') as HTMLElement
            ).getBoundingClientRect().top,
    )
    expect(Math.abs(top)).toBeLessThan(2)
    await page.click('#turn')
    await page.waitForTimeout(300)
    await page.click('#far')
    await page.waitForTimeout(300)
    expect((await standing(page, 4000)).in).toBeCloseTo(20, 0)
})

// THE REVERT: hand `size` nothing to do with `padding`'s starts, and an item after the open one stands 148
// pixels short once the open one is out of `shown`; measure items, and it strays as the width animates.
test('items stand where their sizes put them, the open one in view or out of it — 51.210', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1000, height: 600 })
    await page.goto(`${base}/sized`)
    await page.waitForTimeout(500)
    // The furthest any item strays from where the sizes put it.
    const strays = (open: number) =>
        page.evaluate((at) => {
            const scroller = document.querySelector('#scroller') as HTMLElement
            const origin =
                scroller.getBoundingClientRect().left - scroller.scrollLeft
            let most = 0
            for (const item of document.querySelectorAll('.item')) {
                const index = Number(item.getAttribute('data-index'))
                const due = origin + index * 48 + (index > at ? 148 : 0)
                const left = item.getBoundingClientRect().left
                most = Math.max(most, Math.abs(left - due))
            }
            return most
        }, open)
    for (const left of [0, 100, 300, 600, 5000, 100_000, 300, 0]) {
        await page
            .locator('#scroller')
            .evaluate((element, to) => element.scrollTo(to, 0), left)
        await page.waitForTimeout(120)
        expect(await strays(0)).toBeLessThan(1)
        expect(await page.locator('.item').count()).toBeLessThan(30)
    }
    await page.click('#end')
    await page.waitForTimeout(600)
    expect(await strays(4990)).toBeLessThan(1)
    await expect(page.locator('.item.open')).toBeInViewport()
})

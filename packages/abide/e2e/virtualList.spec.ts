// 51.63, 51.64, 51.206, 51.207, 51.208 IN A REAL BROWSER, against a served build: a list the WINDOW scrolls, in a layout
// switched and a window resized, and one under a sticky header its scroll padding stands for. What a
// resize delivery changes while it is under way, and where a fractional scroll lands, are questions
// only a browser answers.

import { expect, type Page, test } from '@playwright/test'
import type { Subprocess } from 'bun'

import { BARE_LAYOUT } from '../bench/BARE_LAYOUT.ts'
import { servedFixture } from './servedFixture.ts'

// ONE TREE AND ONE SERVER PER PROJECT, for `routing.spec.ts`'s reason.
test.describe.configure({ mode: 'default' })

// The notices are kept from before the list mounts, so its first measurement is heard too.
const RESIZED = `<script>
import { onError, reactive, virtualList } from '@abide/abide'

const ITEMS = Array.from({ length: 1603 }, (_, index) => index)
let grid = reactive(true)
let heard = reactive<string[]>([])
onError((error) => {
    heard = [...heard, String(error)]
})
const list = virtualList({
    items: ITEMS,
    key: (item) => item,
    section: (item) => String(Math.floor(item / 100)),
})
</script>

<main>
    <button id="switch" onclick={() => { grid = !grid }}>switch</button>
    <nav id="jumps">
        {#for section of list.sections.all key section.label}
            <button {...list.sections.jump(section)}>{section.label}</button>
        {/for}
    </nav>
    <ol id="heard">{#for said of heard}<li>{said}</li>{/for}</ol>
    <div id="list" class:grid={grid} {...list.host}>
        {#for entry of list.shown key entry.key}
            <div {...list.item(entry)}>{'some words that wrap '.repeat(1 + entry.index % 7)}</div>
        {/for}
    </div>
</main>

<style>
#switch { position: fixed; top: 0; }
#heard { position: fixed; bottom: 0; }
#jumps { position: fixed; top: 0; left: 80px; }
#list.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; align-items: start; }
</style>`

// Rows of a height no pixel divides, so a landing is fractional.
const PADDED = `<script>
import { virtualList } from '@abide/abide'

const ITEMS = Array.from({ length: 1603 }, (_, index) => index)
const list = virtualList({
    items: ITEMS,
    key: (item) => item,
    section: (item) => String(Math.floor(item / 100)),
})
</script>

<main>
    <nav>
        {#for section of list.sections.all key section.label}
            <button {...list.sections.jump(section)}>{section.label}</button>
        {/for}
    </nav>
    <div {...list.host}>
        {#for entry of list.shown key entry.key}
            <div class="row" {...list.item(entry)}>{entry.index}</div>
        {/for}
    </div>
</main>

<style>
:global(html:has(.row)) { scroll-padding-top: 88px; }
nav { position: sticky; top: 0; height: 88px; background: white; }
.row { height: 64.3px; }
</style>`

// A grid of four a row whose sections of five start mid-row, the last of them too near the end to reach
// the top, under a padding that is a share of the view. `seen` is every section marked, in turn.
const GRID = `<script>
import { reactive, virtualList, watch } from '@abide/abide'

let behavior = reactive<'auto' | 'smooth'>('auto')
const ITEMS = Array.from({ length: 400 }, (_, index) => index)
const list = virtualList({
    items: ITEMS,
    key: (item) => item,
    section: (item) => String(Math.floor(item / 5)),
    behavior: () => behavior,
})
const seen: (string | undefined)[] = []
watch(() => {
    seen.push(list.sections.current)
    Object.assign(globalThis, { seen })
})
</script>

<main>
    <nav>
        <button id="smooth" onclick={() => { behavior = 'smooth' }}>smooth</button>
        {#for section of list.sections.all key section.label}
            <button {...list.sections.jump(section)}>{section.label}</button>
        {/for}
    </nav>
    <div id="list" {...list.host}>
        {#for entry of list.shown key entry.key}
            <div class="cell" {...list.item(entry)}>{entry.index}</div>
        {/for}
    </div>
</main>

<style>
:global(html:has(#smooth)) { scroll-padding-top: 10%; }
nav { position: fixed; top: 0; height: 60px; overflow: auto; background: white; }
main { margin: -8px 0; }
#list { display: grid; grid-template-columns: repeat(4, 1fr); }
.cell { height: 100px; }
</style>`

let server: Subprocess | undefined
let base = ''

// Playwright's "no fixtures" spelling — see `routing.spec.ts`.
test.beforeAll(async ({}, testInfo) => {
    ;({ base, server } = await servedFixture(
        `e2e-virtual-list-${testInfo.project.name}`,
        {
            'layout.abide': BARE_LAYOUT,
            'resized/index.abide': RESIZED,
            'padded/index.abide': PADDED,
            'grid/index.abide': GRID,
        },
    ))
})

test.afterAll(() => {
    server?.kill()
})

// THE REVERT: call `derive` from the two `resized` listeners rather than the frame.
test('a layout switched and a window resized raise no resize loop — 51.206', async ({
    page,
}) => {
    await page.addInitScript(() => {
        const notices: string[] = []
        Object.assign(globalThis, { notices })
        addEventListener('error', (event) =>
            notices.push((event as ErrorEvent).message),
        )
    })
    await page.setViewportSize({ width: 1600, height: 800 })
    await page.goto(`${base}/resized`)
    const list = page.locator('#list')
    // Mounted and measured: rows are left out below.
    await expect
        .poll(() =>
            list.evaluate((element) =>
                Number.parseFloat(
                    (element as HTMLElement).style.paddingBlockEnd,
                ),
            ),
        )
        .toBeGreaterThan(1000)
    await page.evaluate(() => scrollTo(0, 20_000))
    for (let round = 0; round < 4; round += 1) {
        await page.click('#switch')
        await page.waitForTimeout(100)
        for (const width of [500, 1200, 800, 1600]) {
            await page.setViewportSize({ width, height: 800 })
            await page.waitForTimeout(100)
        }
    }
    expect(
        await page.evaluate(
            () => (globalThis as unknown as { notices: string[] }).notices,
        ),
    ).toEqual([])
    await expect(page.locator('#heard li')).toHaveCount(0)
})

// THE REVERT: leave the scroll padding out of `current`'s row, and the section before is current; leave
// out the tolerance, and it is wherever the landing was rounded down.
test("a jump's section is current under a scroll padding — 51.64, 51.166", async ({
    page,
}) => {
    await page.goto(`${base}/padded`)
    const jumps = page.locator('nav button')
    await expect(jumps.first()).toHaveAttribute('aria-current', 'true')
    for (const label of ['9', '14', '1', '7', '3']) {
        await page.getByRole('button', { name: label, exact: true }).click()
        const current = page.locator('nav [data-current]')
        // Past the click's own mark: what stands is what the scroll's frame read.
        await page.waitForTimeout(200)
        await expect(current).toHaveText(label)
        expect(
            await page
                .locator(`[data-index="${Number(label) * 100}"]`)
                .evaluate((row) => row.getBoundingClientRect().top),
        ).toBeCloseTo(88, -1)
    }
})

async function openGrid(page: Page): Promise<void> {
    await page.setViewportSize({ width: 1200, height: 800 })
    await page.goto(`${base}/grid`)
    await expect
        .poll(() =>
            page
                .locator('#list')
                .evaluate(
                    (element) => (element as HTMLElement).style.paddingBlockEnd,
                ),
        )
        .toMatch(/^[1-9]/)
}

const marked = (page: Page) => page.locator('nav [data-current]')
const jump = (page: Page, label: string) =>
    page.getByRole('button', { name: label, exact: true }).click()
const scrollY = (page: Page) => page.evaluate(() => window.scrollY)

// THE REVERT: read the padding's number without its unit, and the row lands at 10 pixels.
test('a scroll padding that is a share of the view lands a row past it — 51.63', async ({
    page,
}) => {
    await openGrid(page)
    await jump(page, '40')
    await page.waitForTimeout(200)
    expect(
        await page
            .locator('[data-index="200"]')
            .evaluate((cell) => cell.getBoundingClientRect().top),
    ).toBeCloseTo(80, 0)
})

// THE REVERT: drop `jumped` from `current`, and 41 reads 40, whose items its row begins with, and the
// last two read a section rows above.
test('a section mid-row or near the end is current after its jump, until scrolled from — 51.207, 51.208', async ({
    page,
}) => {
    await openGrid(page)
    for (const label of ['41', '79', '78', '2']) {
        await jump(page, label)
        await page.waitForTimeout(250)
        await expect(marked(page)).toHaveText(label)
    }
    // Row 2 landed; eight rows on, the first item past the padding is 40.
    await page.evaluate(() => scrollBy(0, 800))
    await expect(marked(page)).toHaveText('8')
})

// THE REVERT: hold only once landed, and `seen` holds the sections passed on the way.
test('a smooth jump marks its section alone, from its press to its landing — 51.207', async ({
    page,
}) => {
    await openGrid(page)
    await page.click('#smooth')
    await jump(page, '61')
    await expect.poll(() => scrollY(page)).toBe(76 * 100 - 80)
    await page.waitForTimeout(250)
    expect(
        await page.evaluate(
            () => (globalThis as unknown as { seen: string[] }).seen,
        ),
    ).toEqual(['0', '61'])
})

// A scroll put off by another, short of the landing and TOWARD it, so its distance only ever shrank.
// THE REVERT: drop the `scrollend` listener, and 61 stays marked where the reader stopped.
test('a smooth jump stopped short lets its section go — 51.208', async ({
    page,
}) => {
    await openGrid(page)
    await page.click('#smooth')
    await jump(page, '61')
    await expect.poll(() => scrollY(page)).toBeGreaterThan(0)
    await page.evaluate(() => scrollTo({ top: 4000, behavior: 'instant' }))
    await page.waitForTimeout(400)
    // Chromium's compositor can land a frame of the scroll put off after the one that put it off. Rows 40
    // and 41 begin with 160 and 164, both of section 32.
    const stopped = await scrollY(page)
    expect(stopped).toBeGreaterThan(3900)
    expect(stopped).toBeLessThan(4100)
    await expect(marked(page)).toHaveText('32')
})

// THE REVERT: leave `nearest` as the jump before left it, and a landing further off lets go at once.
test('a smooth jump pressed over another keeps the last one pressed — 51.207', async ({
    page,
}) => {
    await openGrid(page)
    await page.click('#smooth')
    for (const label of ['61', '21', '71', '11']) {
        await jump(page, label)
        await page.waitForTimeout(90)
        await expect(marked(page)).toHaveText(label)
    }
    await expect.poll(() => scrollY(page)).toBe(13 * 100 - 80)
    await page.waitForTimeout(250)
    await expect(marked(page)).toHaveText('11')
})

// An instant scroll and the jump in one task, then up to three frames apart: the first's `scrollend` is
// owed as the jump is made. THE REVERT: drop `scrollEnded`'s read of `jumpedFrom`, and in chromium it lets 61 go.
test('a smooth jump keeps its section through the end of a scroll before it — 51.207, 51.208', async ({
    page,
}) => {
    await openGrid(page)
    await page.click('#smooth')
    for (const wait of [0, 1, 2, 3]) {
        const marks = await page.evaluate(async (frames) => {
            const button = (label: string) =>
                [...document.querySelectorAll('nav button')].find(
                    (each) => each.textContent === label,
                ) as HTMLElement
            const frame = () =>
                new Promise((resolve) => requestAnimationFrame(resolve))
            window.scrollTo({ top: 100, behavior: 'instant' })
            for (let at = 0; at < frames; at += 1) await frame()
            button('61').click()
            const seen = new Set<string | null | undefined>()
            for (let at = 0; at < 60; at += 1) {
                await frame()
                seen.add(
                    document.querySelector('nav [data-current]')?.textContent,
                )
            }
            return [...seen]
        }, wait)
        expect(marks, `${wait} frames apart`).toEqual(['61'])
    }
})

// Rows of every height: the ones a jump brings in re-measure the row, which moves every row above.
// What these rows move is under half of one, so `hold`'s `remeasured` arm is the unit tests' to revert;
// THE REVERT here: drop `jumped` from `current`, and a section mid-row reads the one before.
test('rows measured after a jump keep its section current — 51.208', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1200, height: 800 })
    await page.goto(`${base}/resized`)
    await expect(page.locator('#jumps [data-current]')).toHaveText('0')
    for (const layout of ['grid', 'column']) {
        if (layout === 'column') await page.click('#switch')
        for (const label of ['9', '15', '4', '12', '1']) {
            await jump(page, label)
            await page.waitForTimeout(300)
            await expect(
                page.locator('#jumps [data-current]'),
                layout,
            ).toHaveText(label)
        }
    }
})

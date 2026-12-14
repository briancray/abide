// 53.113-53.114 IN A REAL BROWSER, against a served build. The emulator loads no frame's page and
// lays nothing out, so whether a frame lands at its content's height — growing and shrinking, as its
// `srcdoc` is swapped, as a page it names grows, and as it navigates — is a browser's to answer, in
// both engines.

import { expect, test } from '@playwright/test'
import type { Subprocess } from 'bun'

import { BARE_LAYOUT } from '../bench/BARE_LAYOUT.ts'
import { servedFixture } from './servedFixture.ts'

// ONE TREE AND ONE SERVER PER PROJECT, for `routing.spec.ts`'s reason.
test.describe.configure({ mode: 'default' })

const PAGE = `<script>
import { reactive, resizeIframe } from '@abide/abide'

let tall = reactive(true)
const doc = (height) => '<body style="margin:0"><div style="height:' + height + 'px"></div></body>'
</script>

<main>
    <button id="shorten" onclick={() => { tall = false }}>shorten</button>
    <iframe id="written" title="written" srcdoc={doc(tall ? 300 : 120)} {...resizeIframe()}></iframe>
    <iframe id="boxed" title="boxed" style="box-sizing: border-box; border: 4px solid; padding: 6px" srcdoc={doc(300)} {...resizeIframe()}></iframe>
    <iframe id="named" title="named" src="/inner" {...resizeIframe()}></iframe>
</main>`

const INNER = `<script>
import { reactive } from '@abide/abide'

let rows = reactive(1)
</script>

<main>
    <button id="more" onclick={() => { rows += 1 }}>more</button>
    {#for row of Array.from({ length: rows }, (_, index) => index) key row}<p class="row">{row}</p>{/for}
    <a id="away" href="/other">other</a>
</main>

<style>
main { margin: 0; }
.row { height: 100px; margin: 0; }
</style>`

const OTHER = `<main><p id="lone">a short page</p></main>

<style>
#lone { height: 40px; margin: 0; }
</style>`

const FRAMED_BY_SELF = `<script server>
import { csp } from '@abide/abide'
import { middleware } from '@abide/abide/server'

middleware(csp({ 'frame-ancestors': ["'self'"] }))
</script>`

let server: Subprocess | undefined
let base = ''

// Playwright's "no fixtures" spelling — see `routing.spec.ts`.
test.beforeAll(async ({}, testInfo) => {
    ;({ base, server } = await servedFixture(
        `e2e-resize-iframe-${testInfo.project.name}`,
        {
            // 21.18 — a page refuses every frame by default; the two framed here admit their own site.
            'layout.abide': `${FRAMED_BY_SELF}\n${BARE_LAYOUT}`,
            'index.abide': PAGE,
            'inner.abide': INNER,
            'other.abide': OTHER,
        },
    ))
})

test.afterAll(() => {
    server?.kill()
})

// The frame's used content height, unrounded: a page's text lays out to a fraction of a pixel in
// WebKit, which `clientHeight` rounds away.
const heightOf = (frame: Element): number =>
    Number.parseFloat(getComputedStyle(frame).height)

// 53.113 — A FRAME TAKES ITS DOCUMENT'S HEIGHT, AND A SHORTER DOCUMENT SHRINKS IT: the new `srcdoc`
// is a new document, loaded. THE REVERT: drop the `load` listener; the frame stays at 300.
test('a srcdoc frame takes its document’s height, and shrinks with it — 53.113, 53.114', async ({
    page,
}) => {
    await page.goto(`${base}/`)
    const written = page.locator('#written')
    await expect.poll(() => written.evaluate(heightOf)).toBe(300)
    await page.click('#shorten')
    await expect.poll(() => written.evaluate(heightOf)).toBe(120)
})

// 53.113 — A FRAME DRAWN BORDER-BOX STILL HOLDS ITS DOCUMENT WHOLE: its border and padding are
// added to the height written. THE REVERT: write the root's height alone; the content box is 280.
test('a border-box frame’s content box is as tall as its document — 53.113', async ({
    page,
}) => {
    await page.goto(`${base}/`)
    const boxed = page.locator('#boxed')
    await expect
        .poll(() => boxed.evaluate((frame) => frame.clientHeight - 12))
        .toBe(300)
})

// 53.113 — A PAGE THE FRAME NAMES GROWS IT AS ITS CONTENT GROWS, with no load between, and a link
// inside shrinks it: abide routes the link in the same document, so the root watched is the one it
// had. A swapped document is the `srcdoc` test's. The heights are read off the frame's own root, so
// the body's margins the bare layout leaves are counted as the frame counts them.
test('a frame naming a page follows it as it grows and as it routes — 53.113', async ({
    page,
}) => {
    await page.goto(`${base}/`)
    const named = page.locator('#named')
    const inside = page.frameLocator('#named')
    const rootHeight = (): Promise<number> =>
        named.evaluate(
            (frame) =>
                (
                    frame as HTMLIFrameElement
                ).contentDocument?.documentElement.getBoundingClientRect()
                    .height ?? -1,
        )
    await expect(inside.locator('.row')).toHaveCount(1)
    const one = await rootHeight()
    await expect.poll(() => named.evaluate(heightOf)).toBeCloseTo(one, 2)
    await inside.locator('#more').click()
    await inside.locator('#more').click()
    await expect(inside.locator('.row')).toHaveCount(3)
    await expect.poll(() => named.evaluate(heightOf)).toBeCloseTo(one + 200, 2)
    await inside.locator('#away').click()
    await expect(inside.locator('#lone')).toBeVisible()
    const short = await rootHeight()
    expect(short).toBeLessThan(one)
    await expect.poll(() => named.evaluate(heightOf)).toBeCloseTo(short, 2)
})

// 30.29 — A STEP OVERTAKEN BEFORE ITS PAGE IS MOUNTED leaves the scroll its entry was left at alone. Two
// steps back, the second while the first is still waiting on the server, then one forward. Only a browser
// has the history and the scroll.

import { expect, test } from '@playwright/test'
import type { Subprocess } from 'bun'

import { servedFixture } from './servedFixture.ts'

// ONE TREE AND ONE WORKER PER PROJECT, for `routing.spec.ts`'s reason.
test.describe.configure({ mode: 'default' })

const page = (name: string, next: string): string =>
    `<main id="${name}" style="height: 5000px"><a id="next" style="position: fixed; top: 0" href="/${next}">${next}</a></main>`

let server: Subprocess | undefined
let base = ''

test.beforeAll(async ({}, testInfo) => {
    ;({ base, server } = await servedFixture(
        `e2e-scroll-memory-${testInfo.project.name}`,
        {
            'one/index.abide': page('one', 'two'),
            'two/index.abide': page('two', 'three'),
            'three/index.abide': page('three', 'one'),
            'guarded/index.abide': `<script server>
import { middleware } from '@abide/abide/server'

middleware(async () => new Response(null, { status: 302, headers: { location: '/one' } }))
</script>

<main id="guarded">guarded</main>`,
        },
    ))
})

test.afterAll(() => {
    server?.kill()
})

// THE REVERT: record the scroll whatever page stands in `Router.left`; `two` is put back at 300, where
// `three` stood as it was stepped over.
test('a step overtaken before it mounts keeps its entry’s scroll — 30.29', async ({
    page,
}) => {
    await page.goto(`${base}/one`)
    await page.waitForLoadState('networkidle')
    await page.locator('#next').click()
    await page.waitForSelector('#two')
    await page.evaluate(() => scrollTo(0, 900))
    await page.locator('#next').click()
    await page.waitForSelector('#three')
    await page.evaluate(() => scrollTo(0, 300))
    // Every page asked for from here waits, so the second step lands inside the first.
    let wait = 400
    await page.route(
        (url) => /\/(one|two)$/.test(url.pathname),
        async (asked) => {
            await new Promise((done) => setTimeout(done, wait))
            await asked.continue().catch(() => {})
        },
    )
    await page.evaluate(async () => {
        history.back()
        await new Promise((done) =>
            addEventListener('popstate', done, { once: true }),
        )
        history.back()
    })
    await page.waitForSelector('#one')
    wait = 0
    await page.evaluate(() => history.forward())
    await page.waitForSelector('#two')
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(900)
})

// 30.30 — THE REVERT: write `null` over the entry stepped to, or keep no copy of what it held; `two`,
// left at 900 by the document before the reload, lands at 0.
test('a reload inside a step keeps the scroll its entry held — 30.29, 30.30', async ({
    page,
}) => {
    await page.goto(`${base}/one`)
    await page.waitForLoadState('networkidle')
    await page.locator('#next').click()
    await page.waitForSelector('#two')
    await page.evaluate(() => scrollTo(0, 900))
    await page.locator('#next').click()
    await page.waitForSelector('#three')
    await page.reload()
    await page.waitForLoadState('networkidle')
    let wait = 2_000
    await page.route(
        (url) => /\/two$/.test(url.pathname),
        async (asked) => {
            await new Promise((done) => setTimeout(done, wait))
            await asked.continue().catch(() => {})
        },
    )
    await page.evaluate(async () => {
        const stepped = new Promise((done) =>
            addEventListener('popstate', done, { once: true }),
        )
        history.back()
        await stepped
    })
    wait = 0
    await page.reload()
    await page.waitForSelector('#two')
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(900)
})

// 30.52 — A RELOADED PAGE IS AT ITS SCROLL AS IT PAINTS, not once it hydrates: the client's code is held
// back here, and the page is at 1200 all the same, put there by the script after its markup. THE REVERT:
// write no script after the page's region in `render`; the page stands at 0 until the bundle lands —
// and in Chromium for good, where `remember`'s `replaceState` on the way out is not kept.
test('a reloaded page lands at its scroll as its markup is parsed, before it hydrates — 30.30, 30.52', async ({
    page,
}) => {
    await page.goto(`${base}/one`)
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => scrollTo(0, 1200))
    await page.route(/\/__abide\/client\/.*\.js$/, async (asked) => {
        await new Promise((done) => setTimeout(done, 3_000))
        await asked.continue().catch(() => {})
    })
    await page.reload({ waitUntil: 'commit' })
    await page.waitForSelector('#one')
    expect(await page.evaluate(() => scrollY)).toBe(1200)
})

// 30.18, 30.27 — THE REVERT: assign `location.href` alone; the address standing, with a fragment, is a jump
// and the document is the one that was there: `loaded again: false`.
test('a document load of the address standing loads it, fragment or none — 30.27', async ({
    page,
}) => {
    await page.goto(`${base}/one`)
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => {
        ;(window as { __KEPT__?: string }).__KEPT__ = 'yes'
        const link = document.createElement('a')
        link.href = '/guarded#notes'
        link.id = 'guarded-link'
        link.style.cssText = 'position: fixed; top: 40px'
        link.textContent = 'guarded'
        document.querySelector('main')?.append(link)
    })
    // The page it names cannot load its modules, so the answer is the document's to ask for.
    await page.route('**/__abide/client/**', (asked) => asked.abort())
    await page.locator('#guarded-link').click()
    await page.waitForTimeout(400)
    await page.unroute('**/__abide/client/**')
    const kept = await page.evaluate(
        () => (window as { __KEPT__?: string }).__KEPT__,
    )
    expect(`loaded again: ${kept === undefined}`).toBe('loaded again: true')
})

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

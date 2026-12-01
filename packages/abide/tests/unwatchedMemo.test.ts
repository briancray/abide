// 6.10 — A MEMO NOTHING WATCHES RELOADS FOR NOBODY. A derived value or an adopter subscribes to an entry
// whether or not anything reads it, so an entry's timer counted runs for as long as the page lived.

import { expect, test } from 'bun:test'

import { memo, reactive, watch } from '#shared'
import { keyedValue } from '#shared/reactive/index.ts'

// THE REVERT: drop the `watched` arm in `Lifetime.ranOut`; a run is made per `ttl` for good, and `runs 0` is
// `runs 4` after the wait for each.
for (const [name, over] of [
    ['adopts', (price: () => Promise<number>): unknown => price()],
    [
        'derives from',
        async (price: () => Promise<number>): Promise<unknown> =>
            (await price()) + 0,
    ],
] as const)
    test(`an entry a value ${name} is reloaded by a read and by no timer once nothing watches — 6.10`, async () => {
        let runs = 0
        const price = memo(async () => (runs += 1), { ttl: 120 })
        const shown = reactive(() => over(price))
        const below = reactive(() => shown.get())
        const stop = watch(() => void below.peek())
        const stopped = watch(() => void shown.error())
        await shown
        stop()
        stopped()
        const stood = runs
        await Bun.sleep(500)
        expect(`runs ${runs - stood}`).toBe('runs 0')
        const read = shown.peek()
        await Bun.sleep(5)
        expect(`read ${typeof read}, reloaded ${runs - stood}`).toBe(
            'read number, reloaded 1',
        )
        // An `async` body is a hop more: it runs again at the read after what it awaits landed.
        shown.peek()
        await Bun.sleep(5)
        expect(shown.peek()).toBe(runs)
        expect(runs - stood).toBe(1)
    })

// 6.1 — AND IT IS WATCHED FROM WHEREVER THE EFFECT STANDS. THE REVERT: ask only an entry's own readers for
// an effect in `leadsToEffect`; the value two below is watched, and nothing reloads, 0 runs.
test('an entry watched through an adopter and a derived value goes on being refreshed — 6.1, 6.10', async () => {
    let runs = 0
    const price = memo(async () => (runs += 1), { ttl: 120 })
    const shown = reactive(() => price())
    const doubled = reactive(() => (shown.get() as number) * 2)
    const seen: number[] = []
    const stop = watch(() => void seen.push(doubled.get()))
    await Bun.sleep(700)
    stop()
    expect(runs).toBeGreaterThan(1)
    expect(seen.at(-1)).toBe(runs * 2)
})

// A watch that comes back reads the reload it finds owed.
test('a value watched again reloads what went stale unwatched — 6.10', async () => {
    let runs = 0
    const price = memo(async () => (runs += 1), { ttl: 120 })
    const shown = reactive(() => price())
    watch(() => void shown.error())()
    await shown
    await Bun.sleep(300)
    const stood = runs
    const seen: unknown[] = []
    const stop = watch(() => void seen.push(shown.peek()))
    await Bun.sleep(5)
    stop()
    expect(runs - stood).toBe(1)
    expect(shown.peek()).toBe(runs)
})

// 6.2 — A MARKED ENTRY IS STILL SWEPT. THE REVERT: mark it and let it out of the order; once its subscriber
// has gone nothing ends it, and 20 of 20 are held.
test('an entry marked unwatched is released once what held it has gone — 6.2, 6.10', async () => {
    const price = keyedValue(async ({ id }: { id: number }) => ({ id }), {
        ttl: 30,
    })
    const id = reactive(0)
    const shown = reactive(() => price({ id: id.get() }))
    for (let at = 0; at < 20; at += 1) {
        id.set(at)
        await shown
        await Bun.sleep(40)
    }
    id.set(-1)
    await shown
    await Bun.sleep(120)
    expect(`${price.entries.size} held`).toBe('1 held')
})

// THE REVERT: ask each reader afresh in `watched`; two to the 24th of them are asked, and the test times out.
test('a value below a chain of diamonds is asked after once — 6.10', async () => {
    const price = memo(async () => 1, { ttl: 20 })
    let top: () => unknown = () => price()
    const first = reactive(() => top())
    let below = first as { get(): unknown }
    for (let level = 0; level < 24; level += 1) {
        const above = below
        const left = reactive(() => above.get())
        const right = reactive(() => above.get())
        below = reactive(() => [left.get(), right.get()])
    }
    top = () => price()
    await first
    ;(below as { get(): unknown }).get()
    const from = performance.now()
    await Bun.sleep(60)
    expect(performance.now() - from).toBeLessThan(300)
})

// 6.3 — A MARKED ENTRY THAT LANDS WHAT IT HELD LIVES AGAIN, though it made no production to say so. THE REVERT:
// drop `ran`; the entry is marked once and never again, `2 runs`, and a watch over it refreshes nothing.
test('a marked entry whose read lands the same value lives a ttl from it — 6.3, 6.10', async () => {
    let runs = 0
    const price = memo(
        () => {
            runs += 1
            return 7
        },
        { ttl: 30 },
    )
    const shown = reactive(() => price())
    shown.peek()
    for (let read = 0; read < 4; read += 1) {
        await Bun.sleep(60)
        shown.peek()
    }
    expect(`${runs} runs`).toBe('5 runs')
    const stop = watch(() => void shown.get())
    await Bun.sleep(200)
    stop()
    expect(runs).toBeGreaterThan(6)
})

// 3.16 TO 3.18, 7.14 AND 13.21 — `stale`, the probe asking whether an invalidate has marked a value
// and its next read will load again. It answers without settling the mark every other probe settles
// (3.2), and an invalidate wakes its readers alone: gated as a WAKE as well as an answer, since a
// spinner woken by the mark would probe and turn the lazy reload into an eager one.

import { expect, test } from 'bun:test'

import { flushSync, type Reactive, reactive, stale, watch } from '#shared'
import { createReactive } from '#shared/reactive/Reactive.ts'

// A loading value carrying `tags`, which `reactive`'s own options do not take.
function tagged(answer: number, tags: string[]): Reactive<number> {
    return createReactive(
        'memo',
        () => Promise.resolve(answer),
        undefined,
        undefined,
        { tags },
    ) as unknown as Reactive<number>
}

// 3.16 — MARKED AT THE INVALIDATE, CLEARED BY THE READ THAT RUNS THE PRODUCER. THE REVERT: drop the
// `settleMark` call from `reloadOwed`; the read leaves it reading true.
test('a value is stale from its invalidate until a read runs its producer — 3.16', async () => {
    let runs = 0
    const value = reactive(() => Promise.resolve((runs += 1)))
    expect(await value).toBe(1)
    expect(value.stale()).toBe(false)
    value.invalidate()
    expect(value.stale()).toBe(true)
    expect(await value).toBe(2)
    expect(value.stale()).toBe(false)
})

// 3.16 — A VALUE BUILT FROM ONE MARKED IS MARKED, since its next read reloads what it reads.
// THE REVERT: answer `isStale` from `OWES_RELOAD` alone; `doubled` reads false.
test('a value built from a marked one is stale — 3.16', async () => {
    const source = reactive(() => Promise.resolve(1))
    await source
    const doubled = reactive(() => source.get() * 2)
    expect(doubled.get()).toBe(2)
    source.invalidate()
    expect(doubled.stale()).toBe(true)
})

// 3.16 — A MARK BELOW ENDS WITH THE RELOAD ABOVE IT, whichever read ran it: the value's own next read
// only recomputes. THE REVERT: answer `staleNow` from `owes !== OWES_NOTHING` alone; `doubled` reads true.
test('a value built from a marked one is not stale once another read reloads the source — 3.16', async () => {
    const source = reactive(() => Promise.resolve(1))
    await source
    const doubled = reactive(() => source.get() * 2)
    doubled.get()
    source.invalidate()
    await source
    expect(doubled.stale()).toBe(false)
})

// 3.17 — ASKING RUNS NOTHING, where asking `busy` settles the mark and reloads (3.2). THE REVERT: call
// `probe(cell)` in `isStale`; the run count reads 2 and the answer false.
test('asking stale runs no producer — 3.17', async () => {
    let runs = 0
    const value = reactive(() => Promise.resolve((runs += 1)))
    await value
    value.invalidate()
    expect(value.stale()).toBe(true)
    expect(value.stale()).toBe(true)
    expect(runs).toBe(1)
})

// 3.18 AND 7.14 — THE MARK WAKES A `stale` READER AND NO OTHER PROBE'S. THE REVERT: call
// `probesMoved(cell)` in `invalidateOne`; the `busy` reader wakes, probes, and the value reloads at
// the mark — `busyRuns` reads 2 and `runs` 2.
test('an invalidate wakes a reader of stale, and not a reader of busy — 3.18, 7.14', async () => {
    let runs = 0
    const value = reactive(() => Promise.resolve((runs += 1)))
    await value
    const seen: boolean[] = []
    let busyRuns = 0
    const stopStale = watch(() => {
        seen.push(value.stale())
    })
    const stopBusy = watch(() => {
        value.busy()
        busyRuns += 1
    })
    value.invalidate()
    flushSync()
    expect(seen).toEqual([false, true])
    expect(busyRuns).toBe(1)
    expect(runs).toBe(1)
    await value
    flushSync()
    expect(seen).toEqual([false, true, false])
    stopStale()
    stopBusy()
})

// 13.21 — ANY, as `busy` asks: one entry marked makes the selection stale. THE REVERT: return `true`
// from `staleOver` only where every value is marked; the one-of-two case reads false.
test('stale over tags answers whether any value carrying them is marked — 13.21', async () => {
    const first = tagged(1, ['part'])
    const second = tagged(2, ['part'])
    await first
    await second
    expect(stale({ tags: ['part'] })).toBe(false)
    first.invalidate()
    expect(stale({ tags: ['part'] })).toBe(true)
    expect(stale(second)).toBe(false)
})

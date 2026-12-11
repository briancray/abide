// 38.199 — `settled` UNDER FAKE TIMERS, and what it names: bun:test's `jest.useFakeTimers()` stops every `setTimeout` and
// freezes every clock, so a wait on either neither resolves nor throws.

import { afterEach, expect, jest, test } from 'bun:test'

import { settled } from '#server/settled.ts'
import { reactive, watch } from '#shared'
import { ambient } from '#shared/reactive/index.ts'
import { keepLoads } from '#shared/reactive/producer.ts'

afterEach(() => {
    jest.useRealTimers()
})

/** What `waiting` settles to, or `'neither'` once enough reads of a file have passed without it. */
async function outcome(waiting: Promise<void>): Promise<string> {
    let said: string | undefined
    waiting.then(
        () => {
            said = 'resolved'
        },
        (thrown: Error) => {
            said = thrown.message
        },
    )
    // Turns of the event loop that no fake timer stops, for as long as the timeout and some.
    for (let turn = 0; said === undefined && turn < 20_000; turn++)
        await Bun.file(import.meta.path).bytes()
    return said ?? 'neither'
}

// THE REVERT: wait on `setTimeout(resolve, 1)` and `performance.now()` in `settled` again; the wait never
// ends under the fakes, and both read `neither`. Drop only `waits` from the deadline and the idle wait
// resolves while the stuck one still reads `neither`.
test('settled resolves, and gives up naming what loads, with fake timers installed — 38.199', async () => {
    keepLoads()
    jest.useFakeTimers()
    const idle = await outcome(settled({ timeout: 50 }))
    const loading = reactive(() => new Promise<number>(() => {}))
    const stop = watch(() => {
        loading.get()
    })
    const stuck = await outcome(settled({ timeout: 50 }))
    stop()
    expect({ idle, stuck: stuck.includes('1 still loading') }).toEqual({
        idle: 'resolved',
        stuck: true,
    })
})

// 38.198 — A VALUE READ ONLY BY VALUES NOTHING READS IS NOT STILL LOADING: the shape of a call whose
// args come from another call's answer, its readers let go before that answer lands — as a server
// pass inside an `App.run` lets its bindings go while the request keeps its values. `to` is left
// read by `series` alone, which nothing reads, and its source has landed. THE REVERT: count only a
// value's own readers in `stalledUnread` again; `to` is named "1 still loading (derived)" until the
// timeout throws, where "resolved" is due.
test('settled resolves over a value read only by values nothing reads — 38.198', async () => {
    keepLoads()
    const answered = Promise.withResolvers<{ anchor: string }>()
    const overview = reactive(() => answered.promise)
    const to = reactive(() => overview.get().anchor)
    const series = reactive(() => `series to ${to.get()}`)
    const stop = watch(() => {
        series.get()
    })
    stop()
    answered.resolve({ anchor: '2024' })
    expect(await outcome(settled({ timeout: 50 }))).toBe('resolved')
})

// 38.199 — A FRAMEWORK VALUE IS NAMED FOR WHAT IT IS: an ambient — the principal's members, `route`'s,
// `online` — left loading is named by its label, not by the kind of value it is. THE REVERT: drop the
// label `ambient` writes on each scope's copy; the stuck one is named "(derived)" where
// "(principal.document)" is due.
test('settled names a framework value still loading by its label — 38.199', async () => {
    keepLoads()
    const loading = ambient('principal.document')(
        () => new Promise<number>(() => {}),
    )
    const stop = watch(() => {
        loading.get()
    })
    const stuck = await outcome(settled({ timeout: 50 }))
    stop()
    expect(stuck).toContain('1 still loading (principal.document)')
})

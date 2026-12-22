// 11.89 — A FAILURE REACHED THROUGH AN ADOPTION ANSWERS WHAT THE ADOPTER ABORTED (2.13). An invalidate
// leaves the adopted value with nothing to serve, the adopter mirrors that, and a body reading the
// adopter aborts on its `NotLanded`; the reload then refuses. The adopter already had nothing to
// serve, so `unserve` woke no one, and the body stood busy for good with no `error()` — a test's
// `settled()` held for its whole timeout by a value an earlier file had built over a `global` memo.

import { expect, test } from 'bun:test'

import { flushSync, reactive, watch } from '#shared'

// THE REVERT: in `mirror`, `unserve(cell)` alone where the adopted value has nothing to serve; the
// reader reads `busy true, error undefined` where `busy false, error Error: refused` is due.
test('a reader the adopter aborted hears the adopted value refuse — 11.89', async () => {
    let answer = Promise.withResolvers<number>()
    const adopted = reactive(() => answer.promise)
    const adopter = reactive(() => adopted)
    const reader = reactive(() => adopter.get() + 1)
    const stop = watch(() => void reader.ready())
    answer.resolve(1)
    await answer.promise
    flushSync()
    expect(reader.peek()).toBe(2)

    answer = Promise.withResolvers<number>()
    adopted.invalidate()
    adopted.refresh()
    flushSync()
    expect(reader.busy()).toBe(true)

    answer.reject(new Error('refused'))
    await answer.promise.catch(() => undefined)
    await Bun.sleep(0)
    flushSync()
    expect(`busy ${reader.busy()}, error ${String(reader.error())}`).toBe(
        'busy false, error Error: refused',
    )
    stop()
})

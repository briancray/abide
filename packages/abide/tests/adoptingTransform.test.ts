// 11.14 — AN ADOPTER'S `transform` IS ITS OWN: what it throws is the adopter's refusal, whoever wrote.

import { expect, test } from 'bun:test'

import { flushSync, reactive, watch } from '#shared'

// THE REVERT: let the mirror's throw out; `set` throws `boom` into the writer, and the reader beside the
// adopter serves 1 for good where 2 is due.
test('a throw out of an adopter reaches no other reader of what it adopted — 11.14', () => {
    let broken = false
    const price = reactive({ amount: 1 })
    const shown = reactive(() => price, {
        transform: (value) => {
            if (broken) throw new Error('boom')
            return value
        },
    })
    const beside = reactive(() => price.get().amount)
    const seen: number[] = []
    const stopShown = watch(() => void shown.error())
    const stopBeside = watch(() => void seen.push(beside.get()))
    flushSync()

    broken = true
    price.set({ amount: 2 })
    flushSync()
    expect(`${shown.error()}, beside ${seen}`).toBe('Error: boom, beside 1,2')
    expect(shown.peek()).toEqual({ amount: 1 })

    broken = false
    price.set({ amount: 3 })
    flushSync()
    expect(shown.get()).toEqual({ amount: 3 })
    expect(`${shown.error()}, beside ${seen}`).toBe('undefined, beside 1,2,3')
    stopShown()
    stopBeside()
})

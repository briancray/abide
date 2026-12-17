// 51.192 — a `combobox`'s and a `select`'s options each read whether they are picked from a cell of
// their own, a tab's parts are the same record at every call, and an accordion lets go of the parts of
// keys no longer listed. Each option is read as a spread
// reads it, inside a watch that asks for its part again on every run.

import { afterEach, expect, test } from 'bun:test'

import {
    accordion,
    combobox,
    flushSync,
    reactive,
    select,
    tabs,
    watch,
} from '#shared'

const ITEMS = Array.from({ length: 40 }, (_, at) => `item${at}`)

const WATCHES: (() => void)[] = []
afterEach(() => {
    for (const stop of WATCHES.splice(0)) stop()
})

/** One watch per item spreading `option(item)`, and a count of how many reran after `change`. */
function optionWakes(
    option: (item: string) => Record<string, unknown>,
): (change: () => void) => number {
    let wakes = 0
    for (const item of ITEMS)
        WATCHES.push(
            watch(() => {
                wakes += 1
                const spread = option(item)
                for (const name in spread) void spread[name]
            }),
        )
    flushSync()
    return (change) => {
        wakes = 0
        change()
        flushSync()
        return wakes
    }
}

// THE REVERT (expected, not yet run): read `data-selected` and `aria-selected` off the one set of
// picked keys, rebuilt each pick, and every pick wakes all 40 options.
test('a pick wakes only the select options whose pick it changes — 51.192', () => {
    const value = reactive<readonly string[]>([])
    const choose = select({ items: ITEMS, multiple: true, value })
    const woken = optionWakes(choose.option)
    expect([
        woken(() => value.set(['item3'])),
        woken(() => value.set(['item3', 'item7'])),
        woken(() => value.set(['item7'])),
    ]).toEqual([1, 1, 1])
})

// THE REVERT (expected, not yet run): read `data-selected` off the one set of picked keys, and each
// pick wakes all 40 options.
test('a pick wakes only the combobox options whose pick it changes — 51.192', () => {
    const value = reactive<string | undefined>(undefined)
    const box = combobox({ items: ITEMS, value })
    const woken = optionWakes(box.option)
    expect([
        woken(() => value.set('item3')),
        woken(() => value.set('item7')),
    ]).toEqual([1, 2])
})

// THE REVERT (expected, not yet run): build a tab's parts afresh at each call, and the tab asked for
// again hands back a new click listener.
test("a tab's parts are the same record at every call — 51.192", () => {
    const strip = tabs({ items: ['one', 'two'] })
    const first = strip.tab('one')
    strip.selected.set('two')
    expect(strip.tab('one')).toBe(first)
    expect(strip.tab('one').button.onclick).toBe(first.button.onclick)
})

// THE REVERT (expected, not yet run): keep every key's parts for the life of the accordion, and
// the parts of the 100 keys listed first are still held — the first key's record comes back as it was.
test('an accordion lets go of the parts of keys no longer listed', () => {
    const items = reactive<readonly number[]>(
        Array.from({ length: 100 }, (_, at) => at),
    )
    const faq = accordion({ items })
    const first = faq.item(0)
    for (let at = 1; at < 100; at += 1) faq.item(at)
    expect(faq.item(0)).toBe(first)
    items.set(Array.from({ length: 10 }, (_, at) => 1000 + at))
    for (let at = 1000; at < 1010; at += 1) faq.item(at)
    expect(faq.item(0)).not.toBe(first)
})

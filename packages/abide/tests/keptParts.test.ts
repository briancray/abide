// 51.192 — a `combobox`'s and a `select`'s options each read whether they are picked from a cell
// of their own, a tab's parts are the same record at every call, and parts let go of for keys no
// longer listed are dropped and stop reading. Each option is read as a spread reads it, inside a
// watch that asks for its part again on every run.

import { afterEach, expect, test } from 'bun:test'

import {
    accordion,
    combobox,
    flushSync,
    listbox,
    reactive,
    select,
    tabs,
    tree,
    watch,
} from '#shared'
import { type ItemKey, pickedCells } from '#shared/itemKey.ts'
import { cellOf } from '#shared/reactive/cellShape.ts'
import type { Reactive } from '#shared/reactive/index.ts'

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

// THE REVERT: read `data-selected` and `aria-selected` off the one set of picked keys, rebuilt each
// pick, and every pick wakes all 40 options — [40, 40, 40] where [1, 1, 1] is due.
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

// THE REVERT: read `data-selected` off the one set of picked keys, and each pick wakes all 40
// options where [1, 2] is due.
test('a pick wakes only the combobox options whose pick it changes — 51.192', () => {
    const value = reactive<string | undefined>(undefined)
    const box = combobox({ items: ITEMS, value })
    const woken = optionWakes(box.option)
    expect([
        woken(() => value.set('item3')),
        woken(() => value.set('item7')),
    ]).toEqual([1, 2])
})

// THE REVERT: build a tab's parts afresh at each call, and the tab asked for again hands back a
// new click listener.
test("a tab's parts are the same record at every call — 51.192", () => {
    const strip = tabs({ items: ['one', 'two'] })
    const first = strip.tab('one')
    strip.selected.set('two')
    expect(strip.tab('one')).toBe(first)
    expect(strip.tab('one').button.onclick).toBe(first.button.onclick)
})

// THE REVERT: keep every key's parts for the life of the accordion, and the parts of the 100 keys
// listed first are still held — the first key's record comes back as it was.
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

// 51.192 — A PICKED CELL PRUNED FROM THE MAP LETS GO OF WHAT IT READS. Built unowned, nothing
// stops it, so held only by the map it stayed on `picked`'s readers once dropped, and every later
// pick marked each key the list had ever rendered. 200 keys read and their watches stopped, then
// 10 others listed.
//
// THE REVERT: drop `letGo` from `pickedCells`' `keptFor`; `picked` holds 210 readers where 10 are
// due.
test('a picked cell pruned from the list stops reading the picked keys — 51.192', () => {
    const picked = reactive<ReadonlySet<ItemKey>>(new Set<ItemKey>())
    let listed: number[] = Array.from({ length: 200 }, (_, at) => at)
    const cellFor = pickedCells(
        picked,
        () => listed.length,
        () => listed,
    )
    const first = listed.map((key) => watch(() => void cellFor(key).get()))
    flushSync()
    for (const stop of first) stop()
    listed = Array.from({ length: 10 }, (_, at) => 1000 + at)
    for (const key of listed) WATCHES.push(watch(() => void cellFor(key).get()))
    flushSync()
    expect(cellOf(picked).readers.length).toBe(10)
})

/** Spreads every part `partsOf(item)` answers, inside a watch per item; answers their stops. */
function spreadEach<Item>(
    items: readonly Item[],
    partsOf: (item: Item) => Record<string, unknown>,
): (() => void)[] {
    const stops = items.map((item) =>
        watch(() => {
            const parts = partsOf(item)
            for (const name in parts) {
                const part = parts[name]
                if (typeof part === 'object' && part !== null)
                    for (const attribute in part)
                        void (part as Record<string, unknown>)[attribute]
            }
        }),
    )
    flushSync()
    return stops
}

// 51.192 — THE SAME FOR A LISTBOX'S ROW AND A TREE'S NODE: each is built unowned, and its values
// read the selection held by the app. 200 read and their watches stopped, then 10 others listed.
//
// THE REVERT: drop `dropRow` / `dropNode` from their `keepListed`; [210, 210] readers of `selected`
// where [10, 10] are due.
test('a listbox row and a tree node pruned from the list stop reading the selection — 51.192', () => {
    const first = Array.from({ length: 200 }, (_, at) => at)
    const next = Array.from({ length: 10 }, (_, at) => 1000 + at)
    const held: number[] = []
    for (const build of [
        (
            items: Reactive<readonly number[]>,
            selected: Reactive<number | undefined>,
        ) => {
            const box = listbox({ items, selected })
            return (key: number) =>
                box.option(key) as unknown as Record<string, unknown>
        },
        (
            items: Reactive<readonly number[]>,
            selected: Reactive<number | undefined>,
        ) => {
            const view = tree({ items, selected, children: () => undefined })
            return (key: number) =>
                view.node(key) as unknown as Record<string, unknown>
        },
    ]) {
        const items = reactive<readonly number[]>(first)
        const selected = reactive<number | undefined>(undefined)
        const partsOf = build(items, selected)
        const own = cellOf(selected).readers.length
        for (const stop of spreadEach(first, partsOf)) stop()
        items.set(next)
        flushSync()
        WATCHES.push(...spreadEach(next, partsOf))
        held.push(cellOf(selected).readers.length - own)
    }
    expect(held).toEqual([10, 10])
})

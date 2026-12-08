// 51.72-51.76 — `sortableTable`'s row checkboxes, driven directly: a listener called with the event a
// browser would send. What a template does with them is the CRM's tests'.

import { expect, test } from 'bun:test'

import { flushSync, jsonSchema, reactive, sortableTable, watch } from '#shared'

// THE REVERT: set the anchor before the write, and the Shift-click on `d` after a refused click on
// `c` runs from `c` rather than `a`, selecting `['a', 'c', 'd']` where `['a', 'b', 'c', 'd']` is due; drop the
// `preventDefault`, and the refused click on `c` reports its box left checked.
test('a refused check leaves the range anchor where it was, and puts the box back — 49.19', () => {
    const selected = reactive<readonly string[] | undefined>(undefined, {
        schema: jsonSchema<readonly string[] | undefined>({
            type: 'array',
            not: { minItems: 2, maxItems: 2 },
        }),
    })
    const table = sortableTable({
        items: ['a', 'b', 'c', 'd'],
        columns: [],
        key: (letter) => letter,
        selected,
    })
    const click = (letter: string, held: MouseEventInit = {}) => {
        const event = new MouseEvent('click', { cancelable: true, ...held })
        ;(table.row(letter).checkbox.onclick as (event: MouseEvent) => void)(
            event,
        )
        flushSync()
        return event.defaultPrevented
    }
    expect(click('a')).toBe(false)
    expect(click('c')).toBe(true)
    expect(selected.get()).toEqual(['a'])
    expect(click('d', { shiftKey: true })).toBe(false)
    expect(selected.get()).toEqual(['a', 'b', 'c', 'd'])
})

// 51.192 — A ROW'S PARTS ARE KEPT, AND A PICK WAKES THE ROWS IT CHANGES: each row and checkbox read as
// a spread reads it, inside a watch that asks `row` for its parts again on every run. Picking one row,
// then another in its place, wakes 2 and 4 of 40 bindings, and no rerun hands back a new listener.
// THE REVERT: build a row's parts afresh at each call, reading the one set picked, and the two picks
// wake 40 bindings each and hand back 40 new listeners.
test('a pick wakes only the rows it changes, and rebinds no listener — 51.192', () => {
    const letters = Array.from({ length: 20 }, (_, at) => `row${at}`)
    const selected = reactive<readonly string[] | undefined>(undefined)
    const table = sortableTable({
        items: letters,
        columns: [],
        key: (letter) => letter,
        selected,
    })
    let wakes = 0
    let rebound = 0
    const stops: (() => void)[] = []
    for (const letter of letters)
        for (const part of ['row', 'checkbox'] as const) {
            let listener: unknown
            stops.push(
                watch(() => {
                    wakes += 1
                    const spread = table.row(letter)[part] as Record<
                        string,
                        unknown
                    >
                    for (const name in spread) void spread[name]
                    if (listener !== undefined && listener !== spread.onclick)
                        rebound += 1
                    listener = spread.onclick
                }),
            )
        }
    flushSync()
    const woken = (change: () => void) => {
        wakes = 0
        change()
        flushSync()
        return wakes
    }
    expect([
        woken(() => selected.set(['row3'])),
        woken(() => selected.set(['row7'])),
        rebound,
    ]).toEqual([2, 4, 0])
    for (const stop of stops) stop()
})

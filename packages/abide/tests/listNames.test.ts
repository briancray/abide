// 49.22 — A LIST IS TAKEN AS `items` AND ITS ITEMS HANDED BACK AS `items`, and a list of anything else is not.

import { expect, test } from 'bun:test'

import {
    breadcrumbs,
    combobox,
    commandPalette,
    flushSync,
    scrollSpy,
    select,
    sortableList,
    sortableTable,
    tree,
    virtualList,
} from '#shared'

const ITEMS = ['a', 'b']

// THE REVERT: name `sortableList`'s list `sorted` again, and it has no `items`.
test('a list taken as items is handed back as items — 49.22', () => {
    const commands = [{ label: 'Add', run: () => {} }]
    const rows = [{ id: 'a' }]
    const box = combobox({ items: ITEMS })
    const palette = commandPalette({ items: commands })
    // Shut, each lists nothing.
    box.open.set(true)
    palette.open.set(true)
    flushSync()
    const handed: Record<string, [object, string, readonly unknown[]]> = {
        select: [select({ items: ITEMS }), 'items', ITEMS],
        combobox: [box, 'items', ITEMS],
        sortableList: [sortableList({ items: ITEMS }), 'items', ITEMS],
        scrollSpy: [scrollSpy({ items: ITEMS }), 'items', ITEMS],
        commandPalette: [palette, 'items', commands],
        sortableTable: [
            sortableTable({
                items: rows,
                columns: [{ key: 'id', label: 'Id' }],
            }),
            'items',
            rows,
        ],
    }
    for (const [component, [parts, name, list]] of Object.entries(handed))
        expect([component, Reflect.get(parts, name)]).toEqual([component, list])
})

// THE REVERT: name `breadcrumbs`' shown crumbs `items`, and an `'overflow'` is listed as a crumb.
test('a list of anything else is not handed back as items — 49.22', () => {
    const others: Record<string, [object, string]> = {
        breadcrumbs: [breadcrumbs({ items: ITEMS, href: String }), 'items'],
        tree: [tree({ items: ITEMS, children: () => [] }), 'items'],
        virtualList: [virtualList({ items: ITEMS }), 'items'],
    }
    for (const [component, [parts, name]] of Object.entries(others))
        expect([component, name in parts, 'shown' in parts]).toEqual([
            component,
            false,
            true,
        ])
})

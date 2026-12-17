// 51.47-51.54, 51.72-51.76 — A TABLE SORTED BY ITS HEADERS AND PICKED BY ITS ROWS, as parts an app
// spreads onto a `<table>` of its own: each header's `aria-sort` and the press that sorts by it, the rows
// in the order the sort names, and a native checkbox per row with a Shift-click range and a header box
// that is mixed while some rows are picked. The app writes every cell.

import type { Column } from './Column.ts'
import {
    type ItemKey,
    keepListed,
    keyerOf,
    type KeyOf,
    type KeyOption,
} from './itemKey.ts'
import { type Live, live } from './live.ts'
import { type Bindable, bindable } from './reactive/bindable.ts'
import { type Reactive, reactive, watch } from './reactive/index.ts'
import { letGo } from './reactive/Reactive.ts'
import { type Disposer, unowned } from './reactive/watch.ts'
import { runOf } from './Selection.ts'
import type { Sort } from './Sort.ts'
import { cellText, sortRows } from './sortRows.ts'

/** The rows and columns of a sortable table, how a row is told apart, and its sort and selection. */
export type SortableTableOptions<Row, Key extends ItemKey = KeyOf<Row>> = {
    /** The rows, in the order they show while no column is sorted. */
    items: Live<readonly Row[]>
    /** The columns: what each sorts by, shows and lines up on. */
    columns: Live<readonly Column<Row>[]>
    /** The column sorted by and its direction: hand it a `Reactive` to read and set the sort. */
    sort?: Bindable<Sort | undefined> | undefined
    /** The keys of the rows picked: hand it a `Reactive` to read and set the selection (51.72). */
    selected?: Bindable<readonly Key[] | undefined> | undefined
} & KeyOption<Row, Key>

/** One column's parts: its header cell, the button in it that sorts, and its body cells. */
export type SortableTableColumn = {
    /** The header cell: its `scope`, `aria-sort`, `data-sort` and `data-align`. */
    readonly header: {
        readonly scope: 'col'
        readonly 'data-sortable-table-header': ''
        readonly 'aria-sort': Sort['direction'] | undefined
        readonly 'data-sort': Sort['direction'] | undefined
        readonly 'data-align': 'start' | 'end' | undefined
    }
    /** The button in the header that sorts by the column (51.50). */
    readonly sort: {
        readonly type: 'button'
        readonly 'data-sortable-table-sort': ''
        readonly onclick: () => void
    }
    /** A body cell of the column: its `data-align`. */
    readonly cell: {
        readonly 'data-sortable-table-cell': ''
        readonly 'data-align': 'start' | 'end' | undefined
    }
}

/** One row's parts: the row, the cell holding its checkbox, the checkbox, and a detail row under it. */
export type SortableTableRow = {
    /** The row: `data-selected` while it is picked. */
    readonly row: {
        readonly 'data-sortable-table-row': ''
        readonly 'data-selected': '' | undefined
    }
    /** The cell holding the row's checkbox. */
    readonly select: { readonly 'data-sortable-table-select': '' }
    /** The row's checkbox: checked while the row is picked, a Shift-click picking the run from the last (51.74). */
    readonly checkbox: {
        readonly type: 'checkbox'
        readonly 'data-sortable-table-checkbox': ''
        readonly 'aria-label': string
        readonly checked: boolean
        readonly onclick: (event: MouseEvent) => void
    }
    /** A row of detail shown under it. */
    readonly detail: { readonly 'data-sortable-table-detail': '' }
}

/** The parts `sortableTable` hands back, each spread onto an element: `<tr {...deals.row(deal).row}>`. */
export type SortableTableParts<Row, Key extends ItemKey = KeyOf<Row>> = {
    /** The table. */
    readonly table: { readonly 'data-sortable-table-table': '' }
    /** The rows in the order the sort names: what a keyed `{#for}` walks. */
    get items(): readonly Row[]
    /** One column's parts. */
    column(column: Column<Row>): SortableTableColumn
    /** One row's parts. */
    row(row: Row): SortableTableRow
    /** The text a cell shows for a column: its `format`, or its value's own. */
    text(row: Row, column: Column<Row>): string
    /** The header's cell holding the checkbox, and the checkbox: checked where every row is picked, mixed where some are (51.75). */
    readonly selectAll: {
        readonly select: {
            readonly scope: 'col'
            readonly 'data-sortable-table-select': ''
        }
        readonly checkbox: {
            readonly type: 'checkbox'
            readonly 'data-sortable-table-checkbox': ''
            readonly 'aria-label': string
            readonly checked: boolean
            readonly onclick: (event: MouseEvent) => void
            readonly 'bind:element': (input: HTMLInputElement) => Disposer
        }
    }
    /** The column sorted by and its direction, read and set. */
    readonly sort: Reactive<Sort | undefined>
    /** The keys of the rows picked, read and set. */
    readonly selected: Reactive<readonly Key[] | undefined>
}

// A row's parts, and the row they were last asked for under its key.
type KeptRow<Row> = {
    row: Row
    parts: SortableTableRow
    isPicked: Reactive<boolean>
}

/** A table sorted by its headers and picked by its rows, as parts to spread onto markup of one's own. */
export function sortableTable<Row, Key extends ItemKey = KeyOf<Row>>(
    options: SortableTableOptions<Row, Key>,
): SortableTableParts<Row, Key> {
    // 49.11 — read where it is used. Keys are held as `ItemKey` inside, and as `Key` at the surface.
    const key: (row: Row) => ItemKey = keyerOf(options)
    const sort = bindable(options.sort) ?? reactive<Sort | undefined>(undefined)
    const selected = (bindable(options.selected) ??
        reactive<readonly Key[] | undefined>(undefined)) as Reactive<
        readonly ItemKey[] | undefined
    >
    const rows = () => live(options.items)
    const columns = () => live(options.columns)

    const sorted = reactive(() => sortRows(rows(), columns(), sort.get()))

    // 51.50 — a header pressed again turns its direction round; a new one sorts its first direction.
    function sortBy(column: Column<Row>) {
        const standing = sort.peek()
        sort.set(
            standing?.key === column.key
                ? {
                      key: column.key,
                      direction:
                          standing.direction === 'ascending'
                              ? 'descending'
                              : 'ascending',
                  }
                : {
                      key: column.key,
                      direction: column.firstDirection ?? 'ascending',
                  },
        )
    }
    const directionOf = (column: Column<Row>) => {
        const standing = sort.get()
        return standing?.key === column.key ? standing.direction : undefined
    }

    // 51.72-51.76 — ROWS PICKED BY NATIVE CHECKBOXES: a table is no grid, so each row's checkbox is in
    // the page's tab order and Space toggles it as the browser does, with nothing to rove.
    const picked = reactive(() => new Set(selected.get()))
    // Read only where the header's box is spread, so a table with nothing selectable holds no value
    // that waits on its rows.
    const every = () =>
        sorted.get().length > 0 &&
        sorted.get().every((row) => picked.get().has(key(row)))
    const some = () =>
        !every() && sorted.get().some((row) => picked.get().has(key(row)))
    // The row a click last checked or cleared, which a Shift-click runs a range from (51.74).
    let anchor: ItemKey | undefined

    function toggle(row: Row, event: MouseEvent) {
        const order = sorted.peek() as readonly Row[]
        const holding = picked.peek() as Set<ItemKey>
        const checked = !holding.has(key(row))
        // 51.74 — Shift runs from the last row clicked, the run checked or cleared with this one.
        const keys = (event.shiftKey && anchor !== undefined
            ? runOf(order.map(key), anchor, key(row))
            : undefined) ?? [key(row)]
        const next = new Set(holding)
        for (const each of keys) {
            if (checked) next.add(each)
            else next.delete(each)
        }
        // 51.73 — the selection keeps the rows' order. 49.19 — a refused write leaves the anchor, and the
        // box the browser has already flipped is put back.
        const refused = selected.set(
            rows()
                .map(key)
                .filter((each) => next.has(each)),
        )
        if (refused !== undefined) {
            event.preventDefault()
            return
        }
        anchor = key(row)
    }

    // ONE ROW PER KEY, KEPT ACROSS CALLS, as `listbox`'s option is (51.192): its checkbox's click is
    // the same function at every call, so a spread rerun binds no listener again, and whether it is
    // picked is its own boolean, so a pick wakes the rows whose box it changes rather than every row
    // reading the one set. Built unowned, as a row's spread is where `row` is first called and its
    // rerun would stop them.
    const kept = new Map<ItemKey, KeptRow<Row>>()
    const dropRow = (held: KeptRow<Row>): void => letGo(held.isPicked)
    function rowOf(row: Row): KeptRow<Row> {
        const each = key(row)
        let held = kept.get(each)
        if (held === undefined) {
            // A long-lived table whose rows have changed many times keeps only those still listed.
            const listed = sorted.peek() ?? []
            keepListed(
                kept,
                listed.length,
                () => listed.map(key),
                // 51.192 — nothing else stops what was built unowned.
                dropRow,
            )
            held = unowned(() => newRow(row, each))
            kept.set(each, held)
        } else held.row = row
        return held
    }
    function newRow(row: Row, each: ItemKey): KeptRow<Row> {
        const isPicked = reactive(() => picked.get().has(each))
        const held: KeptRow<Row> = {
            row,
            isPicked,
            parts: {
                row: {
                    'data-sortable-table-row': '',
                    get 'data-selected'() {
                        return isPicked.get() ? '' : undefined
                    },
                },
                select: { 'data-sortable-table-select': '' },
                checkbox: {
                    type: 'checkbox',
                    'data-sortable-table-checkbox': '',
                    get 'aria-label'() {
                        const first = columns()[0]
                        return `Select ${first === undefined ? each : cellText(held.row, first)}`
                    },
                    get checked() {
                        return isPicked.get()
                    },
                    onclick: (event: MouseEvent) => toggle(held.row, event),
                },
                detail: { 'data-sortable-table-detail': '' },
            },
        }
        return held
    }

    return {
        table: { 'data-sortable-table-table': '' },
        get items() {
            return sorted.get()
        },
        column: (column) => ({
            header: {
                scope: 'col',
                'data-sortable-table-header': '',
                get 'aria-sort'() {
                    return directionOf(column)
                },
                get 'data-sort'() {
                    return directionOf(column)
                },
                'data-align': column.align,
            },
            sort: {
                type: 'button',
                'data-sortable-table-sort': '',
                onclick: () => sortBy(column),
            },
            cell: {
                'data-sortable-table-cell': '',
                'data-align': column.align,
            },
        }),
        row: (row) => rowOf(row).parts,
        text: cellText,
        selectAll: {
            select: { scope: 'col', 'data-sortable-table-select': '' },
            checkbox: {
                type: 'checkbox',
                'data-sortable-table-checkbox': '',
                'aria-label': 'Select every row',
                get checked() {
                    return every()
                },
                // 51.75 — the header's box, toggling every row.
                onclick: (event: MouseEvent) => {
                    const refused = selected.set(every() ? [] : rows().map(key))
                    if (refused !== undefined) event.preventDefault()
                },
                // Mixed is a property with no attribute, so it is set on the element itself.
                'bind:element': (input: HTMLInputElement) =>
                    watch(() => {
                        input.indeterminate = some()
                    }),
            },
        },
        sort,
        selected: selected as Reactive<readonly Key[] | undefined>,
    }
}

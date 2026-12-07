import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount } from '@abide/harness/abide'
import { atMost } from '@abide/harness/gate'

import DetailRow from './DetailRow.abide'
import FirstDescending from './FirstDescending.abide'
import SortByHeader from './SortByHeader.abide'
import SortByValue from './SortByValue.abide'

const column = (index: number) =>
    [...document.querySelectorAll('tbody tr')].map(
        (row) => row.children[index]?.textContent,
    )
const header = (label: string) =>
    [...document.querySelectorAll('thead th')].find(
        (cell) => cell.textContent?.trim() === label,
    ) as HTMLElement
function sortBy(label: string) {
    ;(header(label).querySelector('button') as HTMLButtonElement).click()
    flushSync()
}
const readout = () => document.querySelector('p')?.textContent

// THE REVERT: loop the rows over `ITEMS` rather than `table.items`, and a sort by Name leaves Item B
// on top.
test("a row's cells sort with it", async () => {
    using _table = await mount(SortByHeader({}))
    expect(column(0)).toEqual(['Item B', 'Item A', 'Item C'])
    sortBy('Name')
    expect(column(0)).toEqual(['Item A', 'Item B', 'Item C'])
    expect(column(1)).toEqual(['36', '85', '54'])
})

// The one text write is the readout's, Sorted by turning round. THE REVERT: key the rows by their
// index rather than `item.id`, and the reverse rewrites the cells in place where it moves the rows.
test('a re-sort moves the rows, building and rewriting none', async () => {
    using _table = await mount(SortByHeader({}))
    sortBy('Count')
    const rows = [...document.querySelectorAll('tbody tr')]
    const work = measure(() => sortBy('Count'))
    // The full reverse, row for row: the same three rows, in the other order.
    const reversed = [...document.querySelectorAll('tbody tr')]
    expect(
        reversed.every((row, at) => row === rows[rows.length - 1 - at]),
    ).toBe(true)
    atMost(work, { nodesCreated: 0, dataWrites: 1, elementsMoved: 2 })
})

// THE REVERT: drop SortByValue's `value`, and Size sorts by its text — Large, Medium, Small.
test('a column sorts by its value, not its text', async () => {
    using _table = await mount(SortByValue({}))
    sortBy('Size')
    expect(column(0)).toEqual(['Small', 'Medium', 'Large'])
})

// THE REVERT: sort every new column ascending, and the first press on Count puts the smallest on top.
test('a first press on Count sorts the largest first — 51.53', async () => {
    using _table = await mount(FirstDescending({}))
    sortBy('Count')
    expect(readout()).toBe('Sorted by: count descending')
    expect(column(1)).toEqual(['85', '54', '36'])
})

// EACH ROW'S DETAIL IS A ROW OF ITS OWN UNDER IT, spanning the columns, and moves with it on a
// sort. THE REVERT: drop `table.row(item).detail` from DetailRow's detail row — it is no detail
// part, and each text reads as a row of its own.
test("each item's text sits in a row of its own under it, and sorts with it", async () => {
    using _table = await mount(DetailRow({}))
    const pairs = () =>
        [...document.querySelectorAll('tbody tr')].map((row) =>
            row.hasAttribute('data-sortable-table-detail')
                ? `detail: ${row.textContent?.trim()}`
                : row.textContent?.trim(),
        )
    sortBy('Name')
    expect(pairs()).toEqual([
        'Item A',
        'detail: Text A',
        'Item B',
        'detail: Text B',
    ])
})

// 51.49, 51.50, 51.51 — THE PARTS SORT THE ROWS THE PAGE WRITES: a header's button sorts by its column,
// a second press turns it round, and the header carries `aria-sort` while it is the one sorted by.
// THE REVERT: have `sort`'s press always set the first direction, and the second press leaves the rows
// ascending.
test('a header press sorts the rows you wrote, and again turns them round', async () => {
    using _table = await mount(SortByHeader({}))
    sortBy('Count')
    expect(header('Count').getAttribute('aria-sort')).toBe('ascending')
    expect(column(0)).toEqual(['Item A', 'Item C', 'Item B'])
    expect(readout()).toBe('Sorted by: count ascending')
    sortBy('Count')
    expect(header('Count').getAttribute('aria-sort')).toBe('descending')
    expect(column(0)).toEqual(['Item B', 'Item C', 'Item A'])
    expect(header('Name').hasAttribute('aria-sort')).toBe(false)
})

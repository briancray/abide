import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import CheckboxPerRow from './CheckboxPerRow.abide'
import SelectAll from './SelectAll.abide'

const boxes = () =>
    [
        ...document.querySelectorAll('tbody input[type=checkbox]'),
    ] as HTMLInputElement[]
const every = () =>
    document.querySelector('thead input[type=checkbox]') as HTMLInputElement
const readout = () => document.querySelector('p')?.textContent
const marked = () =>
    [...document.querySelectorAll('tbody tr[data-selected]')].map(
        (row) => row.children[1]?.textContent,
    )
function click(box: HTMLInputElement, shiftKey = false) {
    box.checked = !box.checked
    box.dispatchEvent(new MouseEvent('click', { shiftKey, bubbles: true }))
    flushSync()
}

// 51.72, 51.73 — A CHECKBOX PER ROW, named by its first cell, picks it, and the row carries
// `data-selected`. THE REVERT: drop `data-selected` from the row, and no row reads picked.
test('a checked row is selected, and named by its item', async () => {
    using _table = await mount(CheckboxPerRow({}))
    expect(boxes()[1]?.getAttribute('aria-label')).toBe('Select Item B')
    click(boxes()[1] as HTMLInputElement)
    expect(readout()).toBe('Selected: b')
    expect(marked()).toEqual(['Item B'])
})

// 51.74 — A SHIFT-CLICK RUNS FROM THE LAST ROW CLICKED, in the order the rows show. THE REVERT: drop
// the anchor, and a Shift-click picks only its own row.
test('a Shift-click picks every row from the last one clicked', async () => {
    using _table = await mount(CheckboxPerRow({}))
    click(boxes()[0] as HTMLInputElement)
    click(boxes()[2] as HTMLInputElement, true)
    expect(readout()).toBe('Selected: a, b, c')
    expect(marked()).toEqual(['Item A', 'Item B', 'Item C'])
})

// 51.75 — THE HEADER'S BOX IS MIXED while some rows are picked, checked once all are, and a click
// on it picks all or none. THE REVERT: never write `indeterminate`, and some reads as none.
test('the header box is mixed for some, and picks every row or none', async () => {
    using _table = await mount(SelectAll({}))
    click(boxes()[0] as HTMLInputElement)
    expect(every().indeterminate).toBe(true)
    expect(every().checked).toBe(false)
    every().click()
    flushSync()
    expect(readout()).toBe('Selected: a, b, c')
    expect(every().checked).toBe(true)
    expect(every().indeterminate).toBe(false)
    every().click()
    flushSync()
    expect(readout()).toBe('Selected: none')
})

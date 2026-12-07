import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import MoveBetweenLists from './MoveBetweenLists.abide'
import MoveSeveralTogether from './MoveSeveralTogether.abide'

const list = (label: string) =>
    document.querySelector(`[aria-label="${label}"]`) as HTMLElement
const statuses = () =>
    [...document.querySelectorAll('.status')].map((line) => line.textContent)
const key = (label: string, name: string, held: KeyboardEventInit = {}) => {
    list(label).dispatchEvent(
        new KeyboardEvent('keydown', { key: name, cancelable: true, ...held }),
    )
    flushSync()
}

// THE REVERT: drop MoveSeveralTogether's `multiple: true`, and Shift with ↓ selects one item where
// two are due.
test('the items selected move together with Alt and the arrows', async () => {
    using _list = await mount(MoveSeveralTogether({}))
    list('List').focus()
    // Shift with the arrows selects a run, as in any listbox.
    key('List', 'ArrowDown', { shiftKey: true })
    expect(document.querySelectorAll('[aria-selected=true]').length).toBe(2)
    key('List', 'ArrowDown', { altKey: true })
    key('List', 'ArrowDown', { altKey: true })
    expect(statuses()).toEqual(['Order: Item 3, Item 4, Item 1, Item 2'])
    // An item outside the selection moves alone.
    key('List', 'Home')
    key('List', 'ArrowDown', { altKey: true })
    expect(statuses()).toEqual(['Order: Item 4, Item 3, Item 1, Item 2'])
})

// THE REVERT: give the two lists different `group`s, and Alt with → leaves Item 1 in First.
test('Alt with ArrowLeft and ArrowRight moves an item between lists', async () => {
    using _lists = await mount(MoveBetweenLists({}))
    list('Second').focus()
    key('Second', 'ArrowDown')
    key('Second', 'ArrowLeft', { altKey: true })
    expect(statuses()).toEqual(['First: Item 1, Item 3', 'Second: Item 2'])
    // Focus follows the item, so the next press moves it again.
    expect(document.activeElement).toBe(list('First'))
    key('First', 'ArrowUp', { altKey: true })
    expect(statuses()).toEqual(['First: Item 3, Item 1', 'Second: Item 2'])
    key('First', 'ArrowRight', { altKey: true })
    expect(statuses()).toEqual(['First: Item 1', 'Second: Item 3, Item 2'])
})

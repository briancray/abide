import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import PickAValue from './PickAValue.abide'

// A row's pointer, read back from the id the parts write on its item.
const pointerOf = (item: Element) =>
    decodeURIComponent(item.id.replace(/^json-\d+-/, ''))
const items = () => [...document.querySelectorAll('[role=treeitem]')]
const shown = () => items().map(pointerOf)
const at = (pointer: string) =>
    items().find((item) => pointerOf(item) === pointer) as HTMLElement
const picked = () => document.querySelector('.status')?.textContent?.trim()
function press(key: string) {
    ;(document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true }),
    )
    flushSync()
}

const ROOT_OPEN = ['', '/name', '/count', '/done', '/note', '/tags', '/section']

// 51.157, 51.158, 51.159, 51.165 — A ROW PER VALUE, told apart by its pointer, the root open and the
// rest shut; Right opens a row in place. THE REVERT: start `expanded` empty, and only the root shows.
test('a row per value, told apart by its pointer, with the root open', async () => {
    using _json = await mount(PickAValue({}))
    expect(shown()).toEqual(ROOT_OPEN)
    expect(at('/section').getAttribute('aria-level')).toBe('2')
    expect(at('/section').getAttribute('aria-expanded')).toBe('false')
    at('/section').focus()
    press('ArrowRight')
    expect(shown().indexOf('/section/title')).toBe(
        shown().indexOf('/section') + 1,
    )
})

// 51.157 — A CLICK PICKS A ROW, and what it picked is inspected by its pointer. THE REVERT: leave
// `inspected` unset on a click, and Picked still reads none.
test('a click picks a row, and the row picked is inspected', async () => {
    using _json = await mount(PickAValue({}))
    expect(picked()).toBe('Picked: none')
    at('/section').focus()
    press('ArrowRight')
    at('/section/title').click()
    flushSync()
    expect(picked()).toBe('Picked: /section/title')
})

// 51.158, 51.205 — A ROW'S CHEVRON OPENS AND SHUTS IT, and picks nothing: the chevron is the
// `expander` the markup puts on each object and array. THE REVERTS: leave the chevron out, and
// `/section` has nothing to press; let its click reach the item, and Picked reads `/section`.
test("a row's toggle opens and shuts it, and picks nothing", async () => {
    using _json = await mount(PickAValue({}))
    const toggle = at('/section').querySelector(
        '[data-tree-expander]',
    ) as HTMLElement
    toggle.click()
    flushSync()
    expect(at('/section').getAttribute('aria-expanded')).toBe('true')
    expect(shown().indexOf('/section/title')).toBe(
        shown().indexOf('/section') + 1,
    )
    expect(picked()).toBe('Picked: none')
    toggle.click()
    flushSync()
    expect(shown()).not.toContain('/section/title')
    expect(at('/name').querySelector('[data-tree-expander]')).toBeNull()
})

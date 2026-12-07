import { afterEach, beforeEach, expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import SelectMany from './SelectMany.abide'

// A platform whose `mod` is Ctrl, so the presses below hold the key the parts read as `mod`.
beforeEach(() => {
    Object.defineProperty(navigator, 'userAgent', {
        configurable: true,
        get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    })
})
afterEach(() => {
    Reflect.deleteProperty(navigator, 'userAgent')
})

const items = () =>
    [...document.querySelectorAll('[role=treeitem]')] as HTMLElement[]
// An item's own name: its text, not its children's.
const nameOf = (item: Element | null) => {
    let name = ''
    for (const node of item?.childNodes ?? [])
        if (node.nodeType === Node.TEXT_NODE) name += node.textContent
    return name.trim()
}
const named = (name: string) =>
    items().find((item) => nameOf(item) === name) as HTMLElement
const selected = () => document.querySelector('p')?.textContent
function click(name: string, init: MouseEventInit = {}) {
    named(name).dispatchEvent(
        new MouseEvent('click', { bubbles: true, ...init }),
    )
    flushSync()
}
function press(key: string, init: KeyboardEventInit = {}) {
    ;(document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', {
            key,
            bubbles: true,
            cancelable: true,
            ...init,
        }),
    )
    flushSync()
}
function openFruit() {
    named('Fruit').focus()
    press('ArrowRight')
}

// 51.98, 51.99, 51.100 — A CLICK PICKS ONE, `mod` ADDS OR TAKES OUT, Shift TAKES THE RUN from the
// last item picked to it, in the order the items show. THE REVERT: toggle on Shift as on `mod`, and
// Shift on Carrot adds it alone rather than the run from Banana.
test('a click picks one node, mod adds another, and Shift takes the run between', async () => {
    using _tree = await mount(SelectMany({}))
    expect(
        document
            .querySelector('[role=tree]')
            ?.getAttribute('aria-multiselectable'),
    ).toBe('true')
    openFruit()
    click('Apple')
    expect(selected()).toBe('Selected: apple')
    click('Vegetables', { ctrlKey: true })
    expect(selected()).toBe('Selected: apple, vegetables')
    click('Banana')
    expect(selected()).toBe('Selected: banana')
    named('Vegetables').focus()
    press('ArrowRight')
    click('Carrot', { shiftKey: true })
    expect(selected()).toBe('Selected: banana, vegetables, carrot')
    expect(named('Vegetables').getAttribute('aria-selected')).toBe('true')
    expect(named('Apple').getAttribute('aria-selected')).toBe('false')
})

// 51.101, 51.102, 51.103 — Space ADDS OR TAKES OUT the node focused, Shift with an arrow carries the
// run along, and `mod+a` takes every node. THE REVERT: drop the run from Shift with an
// arrow, and focus moves to Banana with Apple alone picked.
test('Space picks the node focused, Shift with an arrow extends, and mod+a takes all', async () => {
    using _tree = await mount(SelectMany({}))
    openFruit()
    press('ArrowDown')
    press(' ')
    expect(selected()).toBe('Selected: apple')
    press('ArrowDown', { shiftKey: true })
    expect(selected()).toBe('Selected: apple, banana')
    press('ArrowDown')
    press(' ')
    expect(selected()).toBe('Selected: apple, banana, vegetables')
    press(' ')
    expect(selected()).toBe('Selected: apple, banana')
    press('a', { ctrlKey: true })
    expect(selected()).toBe(
        'Selected: fruit, apple, banana, vegetables, carrot',
    )
})

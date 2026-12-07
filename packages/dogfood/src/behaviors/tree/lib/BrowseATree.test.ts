import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import BrowseATree from './BrowseATree.abide'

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
const shown = () =>
    items()
        .filter((item) => item.closest('[role=group][hidden]') === null)
        .map(nameOf)
const focused = () => nameOf(document.activeElement)
const selected = () => document.querySelector('p')?.textContent
function press(key: string) {
    ;(document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true }),
    )
    flushSync()
}

// 51.77, 51.78, 51.84 — EACH ITEM SAYS WHERE IT STANDS: its depth, its siblings and its place among
// them, and a branch whether it is open; a shut branch's children are hidden. THE REVERT: write no
// `aria-level`, and Apple reads none.
test('an item says its depth and place, and a shut branch hides its children', async () => {
    using _tree = await mount(BrowseATree({}))
    expect(
        document.querySelector('[role=tree]')?.getAttribute('aria-label'),
    ).toBe('Foods')
    expect(named('Fruit').getAttribute('aria-expanded')).toBe('false')
    expect(named('Apple').getAttribute('aria-level')).toBe('2')
    expect(named('Banana').getAttribute('aria-posinset')).toBe('2')
    expect(named('Banana').getAttribute('aria-setsize')).toBe('2')
    expect(named('Apple').hasAttribute('aria-expanded')).toBe(false)
    expect(shown()).toEqual(['Fruit', 'Vegetables'])
})

// 51.79, 51.80 — ONE ITEM IS IN THE TAB ORDER, and Up and Down rove the ones that show, stopping at
// the ends. THE REVERT: rove with wrap, and Down from Vegetables lands on Fruit.
test('Down and Up move through the items that show, and stop at the ends', async () => {
    using _tree = await mount(BrowseATree({}))
    expect(items().filter((item) => item.tabIndex === 0)).toHaveLength(1)
    named('Fruit').focus()
    press('ArrowDown')
    expect(focused()).toBe('Vegetables')
    press('ArrowDown')
    expect(focused()).toBe('Vegetables')
    press('ArrowUp')
    press('ArrowUp')
    expect(focused()).toBe('Fruit')
    press('End')
    expect(focused()).toBe('Vegetables')
    press('Home')
    expect(focused()).toBe('Fruit')
})

// 51.81 — RIGHT OPENS, then enters; LEFT shuts, then climbs. THE REVERT: drop the climb, and Left on
// Apple stays on Apple.
test('Right opens a branch and enters it; Left shuts it and climbs to its parent', async () => {
    using _tree = await mount(BrowseATree({}))
    named('Fruit').focus()
    press('ArrowRight')
    expect(named('Fruit').getAttribute('aria-expanded')).toBe('true')
    expect(focused()).toBe('Fruit')
    press('ArrowRight')
    expect(focused()).toBe('Apple')
    expect(
        items()
            .filter((item) => item.tabIndex === 0)
            .map((item) => item.id),
    ).toEqual([named('Apple').id])
    press('ArrowLeft')
    expect(focused()).toBe('Fruit')
    press('ArrowLeft')
    expect(named('Fruit').getAttribute('aria-expanded')).toBe('false')
})

// 51.82, 50.40 — A LETTER MOVES TO THE NEXT ITEM IT STARTS, as a menu's does: the same type-ahead.
// THE REVERT: answer `-1` from `typeahead`, and V leaves focus on Fruit.
test('a letter moves to the next item whose name starts with it', async () => {
    using _tree = await mount(BrowseATree({}))
    named('Fruit').focus()
    press('v')
    expect(focused()).toBe('Vegetables')
})

// 51.83 — A CLICK OR ENTER PICKS the item it lands in, not the branches around it. THE REVERT: drop
// the check for the item clicked, and a click on Apple picks Fruit, the branch it bubbles to.
test('a click picks the item it lands in, and Enter picks the one focused', async () => {
    using _tree = await mount(BrowseATree({}))
    named('Fruit').focus()
    press('ArrowRight')
    named('Apple').click()
    flushSync()
    expect(selected()).toBe('Selected: apple')
    expect(named('Apple').getAttribute('aria-selected')).toBe('true')
    press('ArrowUp')
    press('Enter')
    expect(selected()).toBe('Selected: fruit')
})

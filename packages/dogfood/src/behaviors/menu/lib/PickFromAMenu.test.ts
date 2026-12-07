import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount } from '@abide/harness/abide'
import { atMost } from '@abide/harness/gate'

import PickFromAMenu from './PickFromAMenu.abide'

const trigger = () =>
    document.querySelector('[aria-haspopup=menu]') as HTMLButtonElement
const menu = () => document.querySelector('[role=menu]') as HTMLElement
const key = (target: Element, name: string) =>
    target.dispatchEvent(
        new KeyboardEvent('keydown', { key: name, bubbles: true }),
    )

// 50.28, 50.30, 50.31, 50.32, 50.38 — THE ARROW KEYS WALK THE ITEMS, wrapping, with Home and End at
// the ends, and Escape hands focus back to the trigger. THE REVERT: write `tabindex` to the item focus
// lands on, and the walk sets an attribute where it should set none.
test('the arrow keys walk the items, and Escape hands focus back', async () => {
    using _menu = await mount(PickFromAMenu({}))
    expect(trigger().getAttribute('aria-controls')).toBe(menu().id)
    key(trigger(), 'ArrowDown')
    flushSync()
    expect(trigger().getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement?.textContent).toBe('Item 1')
    // Focus moves, and nothing in the menu is written to move it.
    const work = measure(() => key(menu(), 'ArrowDown'))
    expect(document.activeElement?.textContent).toBe('Item 2')
    atMost(work, { attributesSet: 0, nodesCreated: 0, elementsMoved: 0 })
    key(menu(), 'ArrowDown')
    expect(document.activeElement?.textContent).toBe('Item 1')
    key(menu(), 'End')
    expect(document.activeElement?.textContent).toBe('Item 2')
    key(menu(), 'Home')
    expect(document.activeElement?.textContent).toBe('Item 1')
    key(menu(), 'Escape')
    flushSync()
    expect(menu().matches(':popover-open')).toBe(false)
    expect(document.activeElement).toBe(trigger())
})

// 50.31 — A PICK RUNS THE ITEM, closes the menu and hands focus back. THE REVERT: leave the menu open
// on a pick, and `aria-expanded` still reads true.
test('a pick runs the item and hands focus back', async () => {
    using _menu = await mount(PickFromAMenu({}))
    trigger().click()
    flushSync()
    expect(menu().matches(':popover-open')).toBe(true)
    ;(document.activeElement as HTMLButtonElement).click()
    flushSync()
    expect(document.querySelector('p')?.textContent).toBe('Picked: Item 1')
    expect(menu().matches(':popover-open')).toBe(false)
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger())
})

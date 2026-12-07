import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import CheckboxItem from './CheckboxItem.abide'

// 50.39 — A CHECKBOX ITEM CHANGES ITS STATE AND LEAVES THE MENU OPEN. THE REVERT: close on a pick of
// any item, and checking Item 1 shuts the menu under the pointer.
test('a checkbox item changes its state and leaves the menu open', async () => {
    using _menu = await mount(CheckboxItem({}))
    ;(document.querySelector('[aria-haspopup=menu]') as HTMLElement).click()
    flushSync()
    const item = document.querySelector(
        '[role=menuitemcheckbox]',
    ) as HTMLElement
    item.click()
    flushSync()
    expect(item.getAttribute('aria-checked')).toBe('true')
    expect(document.querySelector('p')?.textContent).toBe('Checked: true')
    expect(
        (document.querySelector('[role=menu]') as HTMLElement).matches(
            ':popover-open',
        ),
    ).toBe(true)
})

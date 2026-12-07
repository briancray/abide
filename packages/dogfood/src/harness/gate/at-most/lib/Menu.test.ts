import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount } from '@abide/harness/abide'
import { atMost } from '@abide/harness/gate'

import Menu from './Menu.abide'

const trigger = () =>
    document.querySelector('[aria-haspopup=menu]') as HTMLButtonElement
const menu = () => document.querySelector('[role=menu]') as HTMLElement
const key = (target: Element, name: string) =>
    target.dispatchEvent(
        new KeyboardEvent('keydown', { key: name, bubbles: true }),
    )

// THE REVERT: move focus by writing a roving `tabindex` on each item, and `attributesSet` is over
// its ceiling of 0.
test('moving focus in the menu writes nothing — 43.40', async () => {
    using _menu = await mount(Menu({}))
    key(trigger(), 'ArrowDown')
    flushSync()
    expect(document.activeElement?.textContent).toBe('Item 1')
    const work = measure(() => key(menu(), 'ArrowDown'))
    expect(document.activeElement?.textContent).toBe('Item 2')
    atMost(work, { attributesSet: 0, nodesCreated: 0 })
})

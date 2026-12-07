import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import StackTheTabs from './StackTheTabs.abide'

const panel = () => document.querySelector('[role=tabpanel]') as HTMLElement

function press(key: string) {
    document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
    flushSync()
}

// 51.36, 51.220 — TABS THAT RUN DOWN move on ↓ and ↑, and the list says which way it runs. THE
// REVERT: drop `orientation: 'vertical'`, and ArrowDown leaves focus on Tab 1 and the panel on Panel 1.
test('tabs that run down move on ArrowDown and ArrowUp, and not on ArrowRight', async () => {
    using _tabs = await mount(StackTheTabs({}))
    const list = document.querySelector('[role=tablist]') as HTMLElement
    expect(list.getAttribute('aria-orientation')).toBe('vertical')
    ;(document.querySelector('[role=tab]') as HTMLElement).focus()
    press('ArrowDown')
    expect(document.activeElement?.textContent).toBe('Tab 2')
    expect(panel().textContent).toBe('Panel 2')
    press('ArrowRight')
    expect(panel().textContent).toBe('Panel 2')
    press('ArrowUp')
    press('ArrowUp')
    expect(document.activeElement?.textContent).toBe('Tab 3')
    expect(panel().textContent).toBe('Panel 3')
})

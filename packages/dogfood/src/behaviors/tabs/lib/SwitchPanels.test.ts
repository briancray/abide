import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount } from '@abide/harness/abide'
import { atMost } from '@abide/harness/gate'

import SelectFromCode from './SelectFromCode.abide'
import SwitchPanels from './SwitchPanels.abide'

const tabs = () => [...document.querySelectorAll<HTMLElement>('[role=tab]')]
const panel = () => document.querySelector('[role=tabpanel]') as HTMLElement

function press(key: string) {
    document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
    flushSync()
}

// THE REVERT: drop the list's keydown handler, and focus stays on Tab 1 with the panel on Panel 1.
test('the arrow keys move between tabs, and the panel follows', async () => {
    using _tabs = await mount(SwitchPanels({}))
    expect(panel().textContent).toBe('Panel 1')
    tabs()[0]?.focus()
    press('ArrowRight')
    expect(document.activeElement?.textContent).toBe('Tab 2')
    expect(panel().textContent).toBe('Panel 2')
    press('ArrowRight')
    expect(document.activeElement?.textContent).toBe('Tab 1')
    expect(panel().textContent).toBe('Panel 1')
    // Only the selected tab is in the page's tab order.
    expect(tabs().map((tab) => tab.getAttribute('tabindex'))).toEqual([
        '0',
        '-1',
    ])
})

// THE REVERT: wrap the tabs in a `{#for}` keyed on `view.selected`, and both are built again on each
// switch — the tabs after it are not the tabs before.
test('switching tabs rewrites the panel, and none of the tabs', async () => {
    using _tabs = await mount(SwitchPanels({}))
    const before = tabs()
    before[0]?.focus()
    const work = measure(() => press('ArrowRight'))
    expect(tabs().every((tab, at) => tab === before[at])).toBe(true)
    expect(tabs().map((tab) => tab.hasAttribute('data-selected'))).toEqual([
        false,
        true,
    ])
    // The panel's one text, the four marks on each of the two tabs (`aria-controls` among them, which
    // only the selected tab writes), and the panel's id and label, which follow the tab selected (51.40)
    atMost(work, { nodesCreated: 0, attributesSet: 10 })
})

// 51.40 — ONE PANEL FOR EVERY TAB: the shared `panel` takes the selected tab's id and label. THE
// REVERT: spread Tab 1's own `view.tab(1).panel` instead, and the panel stays labelled by Tab 1
// whichever is selected.
test('the tabs share one panel, labelled by whichever is selected', async () => {
    using _tabs = await mount(SwitchPanels({}))
    const shown = panel()
    expect(shown.getAttribute('aria-labelledby')).toBe(tabs()[0]?.id ?? null)
    tabs()[1]?.click()
    flushSync()
    expect(panel()).toBe(shown)
    expect(shown.getAttribute('aria-labelledby')).toBe(tabs()[1]?.id ?? null)
    expect(tabs().map((tab) => tab.getAttribute('aria-controls'))).toEqual([
        null,
        shown.id,
    ])
})

// THE REVERT: hand `tabs` no `selected`, and the click selects Tab 2 while `tab` — and the panel
// reading it — stays on 1.
test('a clicked tab writes its key to `selected`, and the panel follows — 51.35', async () => {
    using _tabs = await mount(SelectFromCode({}))
    expect(panel().textContent).toBe('Panel 1')
    tabs()[1]?.click()
    flushSync()
    expect(panel().textContent).toBe('Panel 2')
    tabs()[0]?.click()
    flushSync()
    expect(panel().textContent).toBe('Panel 1')
})

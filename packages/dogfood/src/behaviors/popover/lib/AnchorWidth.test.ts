import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import AnchorWidth from './AnchorWidth.abide'

// 50.27 — THE OPEN PANEL CARRIES ITS BUTTON'S WIDTH as `--anchor-width`, which its class reads.
// Laid out 120 wide: a DOM with no layout measures every box as empty, and `0px` is no width at all.
// THE REVERT: write the panel's own width in the anchored placement — the property reads `0px`.
test('the open panel carries its trigger width as --anchor-width — 50.27', async () => {
    using _panel = await mount(AnchorWidth({}))
    const panel = document.querySelector('[popover]') as HTMLElement
    const button = document.querySelector('button') as HTMLButtonElement
    button.getBoundingClientRect = () => new DOMRect(0, 0, 120, 32)
    button.click()
    flushSync()
    expect(panel.matches(':popover-open')).toBe(true)
    expect(panel.style.getPropertyValue('--anchor-width')).toBe('120px')
})

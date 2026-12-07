import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import AnchorWidth from './AnchorWidth.abide'

// 50.27 — THE OPEN PANEL CARRIES ITS BUTTON'S WIDTH as `--anchor-width`, which its class reads.
// THE REVERT: stop writing `--anchor-width` in the anchored placement — the property reads empty.
test('the open panel carries its trigger width as --anchor-width — 50.27', async () => {
    using _panel = await mount(AnchorWidth({}))
    const panel = document.querySelector('[popover]') as HTMLElement
    ;(document.querySelector('button') as HTMLButtonElement).click()
    flushSync()
    expect(panel.matches(':popover-open')).toBe(true)
    expect(panel.style.getPropertyValue('--anchor-width')).toMatch(/px$/)
})

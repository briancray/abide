import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import OneValue from './OneValue.abide'

const thumb = () => document.querySelector('[role=slider]') as HTMLElement
const readout = () => document.querySelector('p')?.textContent
function press(key: string) {
    thumb().dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
    flushSync()
}

// 51.184 — ONE THUMB, named by `label` and bounded by `min` and `max`, with no group around it.
// THE REVERT: name the lone thumb from `labels`, and it reads `Minimum`.
test('one thumb is a slider named by the label, bounded by min and max', async () => {
    using _value = await mount(OneValue({}))
    expect(document.querySelectorAll('[role=slider]').length).toBe(1)
    expect(document.querySelector('[role=group]')).toBeNull()
    expect(thumb().getAttribute('aria-label')).toBe('Value')
    expect(thumb().getAttribute('aria-valuemin')).toBe('0')
    expect(thumb().getAttribute('aria-valuemax')).toBe('100')
    expect(thumb().getAttribute('aria-valuenow')).toBe('50')
    expect(readout()).toBe('Value: 50')
})

// 51.86, 51.87, 51.90 — THE KEYS STEP THE THUMB to the ends and no further, and the fill runs from
// `min` to it. THE REVERT: keep the fill's `left` at the value, and it spans nothing.
test('the keys step the thumb within min and max, the fill running from min to it — 51.89', async () => {
    using _value = await mount(OneValue({}))
    press('PageUp')
    expect(thumb().getAttribute('aria-valuenow')).toBe('60')
    expect(
        document.querySelector('[data-slider-fill]')?.getAttribute('style'),
    ).toBe('left: 0%; right: 40%')
    press('End')
    press('ArrowRight')
    expect(thumb().getAttribute('aria-valuenow')).toBe('100')
    expect(readout()).toBe('Value: 100')
    press('Home')
    press('ArrowLeft')
    expect(thumb().getAttribute('aria-valuenow')).toBe('0')
    expect(readout()).toBe('Value: 0')
})

import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import KeyboardReadout from './KeyboardReadout.abide'

const chart = () => document.querySelector('svg') as SVGSVGElement
const tip = () => document.querySelector('[role=tooltip]') as HTMLElement
const value = () =>
    document.querySelector('[data-chart-readout-value]')?.textContent

/** A key pressed on the chart, bubbling to the document as a browser's does. */
function press(key: string) {
    chart().dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
    flushSync()
}

// 52.69, 50.46 — THE CHART READS FROM THE KEYBOARD: it takes focus, the arrows step the crosshair one
// month at a time and stop at the ends, Home and End go to the first and the last, the readout
// describes the chart while it shows, and an Escape — or focus leaving — puts the crosshair away.
// THE REVERT: drop `{...plot.root}` from the `svg` — the chart takes no focus, and no arrow pressed
// on it opens the readout.
test('the arrows step the crosshair month by month, and Escape puts it away', async () => {
    using _chart = await mount(KeyboardReadout({}))
    expect(chart().getAttribute('tabindex')).toBe('0')
    press('ArrowRight')
    expect(value()).toBe('Sales: 10')
    expect(chart().getAttribute('aria-describedby')).toBe(tip().id)
    press('ArrowRight')
    expect(value()).toBe('Sales: 30')
    press('End')
    expect(value()).toBe('Sales: 40')
    press('ArrowRight')
    expect(value()).toBe('Sales: 40')
    press('Home')
    expect(value()).toBe('Sales: 10')
    press('Escape')
    expect(chart().hasAttribute('data-hovering')).toBe(false)
    // The readout's element leaves with the crosshair.
    expect(tip()).toBeNull()
    expect(chart().hasAttribute('aria-describedby')).toBe(false)
    press('ArrowLeft')
    expect(value()).toBe('Sales: 40')
    chart().dispatchEvent(new FocusEvent('focusout'))
    flushSync()
    expect(chart().hasAttribute('data-hovering')).toBe(false)
})

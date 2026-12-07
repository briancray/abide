import { expect, test } from 'bun:test'

import { announce, flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import OwnUnits from './OwnUnits.abide'

// The live regions a layout spreads; what they hold is what a screen reader is read.
const regions = announce.host()
const chart = () => document.querySelector('svg') as SVGSVGElement
const texts = (selector: string) =>
    [...document.querySelectorAll(selector)].map((node) => node.textContent)
function press(key: string) {
    chart().dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
    flushSync()
}

// 52.118 — A SERIES SCALED TO SHARE AN AXIS READS IN ITS OWN UNITS: both lines are drawn as shares of
// their peaks, and the readout and what a key move announces are the dollars and the orders behind
// them. THE REVERT: drop Orders' `format` — 'Orders: 1' where '9 orders' is due.
test('each series reads its own units, though both are drawn as shares of their peaks', async () => {
    using _chart = await mount(OwnUnits({}))
    press('End')
    expect(texts('[data-chart-readout-value]')).toEqual([
        'Sales: $40,000.00',
        'Orders: 9 orders',
    ])
    press('ArrowLeft')
    expect(regions.said('polite')[0]?.text).toBe(
        '2, Sales: $30,000.00, Orders: 8 orders',
    )
})

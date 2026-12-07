import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import StackAsShares from './StackAsShares.abide'

const chart = () => document.querySelector('svg') as SVGSVGElement
const texts = (selector: string) =>
    [...document.querySelectorAll(selector)].map((node) => node.textContent)

// 52.59, 52.60 — AS SHARES, EVERY MONTH REACHES THE TOP, the axis reads percentages and the readout
// reads each count and its share. THE REVERT: drop `normalize` — the axis reads '0' to '12', and Pears'
// columns stop short of the top.
test('as shares, every month fills the column and reads its share', async () => {
    using _chart = await mount(StackAsShares({}))
    expect(texts('[data-chart-tick][data-axis=y]')).toEqual([
        '0%',
        '20%',
        '40%',
        '60%',
        '80%',
        '100%',
    ])
    for (const top of chart().querySelectorAll(
        "[data-chart-bar][data-series='1']",
    ))
        expect(Number(top.getAttribute('y'))).toBeCloseTo(0)
    chart().getBoundingClientRect = () => new DOMRect(0, 0, 600, 240)
    chart().dispatchEvent(new PointerEvent('pointermove', { clientX: 0 }))
    flushSync()
    expect(texts('[data-chart-readout-value]')).toEqual([
        'Apples: 4 (57.1%)',
        'Pears: 3 (42.9%)',
    ])
})

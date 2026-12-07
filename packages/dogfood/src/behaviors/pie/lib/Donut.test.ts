import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import Donut from './Donut.abide'

// 52.66 — A DONUT'S HOLE IS `inner` OF THE RADIUS: 0.6 of 50 leaves a ring from 30 to 50, stroked 20
// wide along its middle. THE REVERT: ignore `inner` — the stroke is 50 wide, a pie.
test('inner: 0.6 leaves a hole of 0.6 of the radius — 52.66', async () => {
    using _ring = await mount(Donut({}))
    const first = document.querySelector('[data-pie-slice]') as SVGCircleElement
    expect(first.getAttribute('r')).toBe('40')
    expect(first.getAttribute('stroke-width')).toBe('20')
})

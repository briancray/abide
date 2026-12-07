import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import FixedAxis from './FixedAxis.abide'

const charts = () => [...document.querySelectorAll('svg')]
const ticks = (chart: SVGSVGElement) =>
    [...chart.querySelectorAll('[data-chart-tick][data-axis=y]')].map(
        (tick) => tick.textContent,
    )

// 52.61 — `bounds` FIXES THE AXIS, so two charts of different values stand on one scale: both run 0 to
// 150, and North's first 40 stands as high on its chart as it would on South's. THE REVERT: drop
// `bounds` — each axis runs over its own values, North's to 70 and South's to 140.
test('both charts are drawn on an axis fixed at 0 to 150 — 52.61', async () => {
    using _charts = await mount(FixedAxis({}))
    const [north, south] = charts() as [SVGSVGElement, SVGSVGElement]
    expect(ticks(north)).toEqual(['0', '50', '100', '150'])
    expect(ticks(south)).toEqual(['0', '50', '100', '150'])
    // 40 of 150, up from the floor at 240 to the top at 0.
    expect(
        north.querySelector('[data-chart-area]')?.getAttribute('d'),
    ).toStartWith('M0,176L')
})

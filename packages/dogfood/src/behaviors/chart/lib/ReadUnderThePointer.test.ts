import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount } from '@abide/harness/abide'
import { atMost } from '@abide/harness/gate'

import ReadUnderThePointer from './ReadUnderThePointer.abide'

const chart = () => document.querySelector('svg') as SVGSVGElement
const tip = () => document.querySelector('[role=tooltip]') as HTMLElement
const texts = (selector: string) =>
    [...document.querySelectorAll(selector)].map((node) => node.textContent)

// Laid out 600 wide: a DOM with no layout measures every box as empty.
function pointAt(month: number) {
    chart().getBoundingClientRect = () => new DOMRect(0, 0, 600, 240)
    chart().dispatchEvent(
        new PointerEvent('pointermove', { clientX: (month / 3) * 600 }),
    )
    flushSync()
}

// 52.26, 52.27, 50.46 — THE READOUT OPENS IN THE CHART'S `tip` against the crosshair, beside it on the
// side with more of the plot, and describes the chart. THE REVERTS: drop `{...plot.tip}` from the
// readout's element — the popover never opens; and drop the `{#if plot.readout}` around it — the
// readout stands with no crosshair, where it is due to leave with it.
test('the crosshair reads each line at the nearest month — 52.28', async () => {
    using _chart = await mount(ReadUnderThePointer({}))
    pointAt(1)
    expect(chart().hasAttribute('data-hovering')).toBe(true)
    expect(tip().matches(':popover-open')).toBe(true)
    expect(tip().getAttribute('data-side')).toBe('right')
    expect(chart().getAttribute('aria-describedby')).toBe(tip().id)
    expect(texts('[data-chart-readout-value]')).toEqual([
        'Sales: 30,000',
        'Target: 20,000',
    ])
    pointAt(3)
    expect(texts('[data-chart-readout-value]')).toEqual([
        'Sales: 40,000',
        'Target: 30,000',
    ])
    expect(tip().getAttribute('data-side')).toBe('left')
    // A pointer moving inside one month's reach redraws nothing.
    const work = measure(() => {
        chart().dispatchEvent(new PointerEvent('pointermove', { clientX: 590 }))
        flushSync()
    })
    atMost(work, { nodesCreated: 0, attributesSet: 0 })
    chart().dispatchEvent(new PointerEvent('pointerleave'))
    flushSync()
    expect(chart().hasAttribute('data-hovering')).toBe(false)
    // The readout's element leaves with the crosshair.
    expect(tip()).toBeNull()
})

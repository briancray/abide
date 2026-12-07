import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import LabelTheAxes from './LabelTheAxes.abide'

const chart = () => document.querySelector('svg') as SVGSVGElement
const texts = (selector: string) =>
    [...document.querySelectorAll(selector)].map((node) => node.textContent)

// 52.118 — THE AXES AND THE READOUT WRITE MONTHS AND DOLLARS: each x by `xFormat`, and each y, and each
// value of a series with no `format` of its own, by `yFormat`. THE REVERT: drop `yFormat` — the y labels
// read '10,000' where '$10K' is due.
test('the axes and the readout write months and dollars — 52.118', async () => {
    using _chart = await mount(LabelTheAxes({}))
    expect(texts('[data-chart-tick][data-axis=x]')).toEqual([
        'Jan',
        'Feb',
        'Mar',
        'Apr',
    ])
    expect(texts('[data-chart-tick][data-axis=y]')).toEqual([
        '$10K',
        '$20K',
        '$30K',
        '$40K',
    ])
    chart().getBoundingClientRect = () => new DOMRect(0, 0, 600, 240)
    chart().dispatchEvent(new PointerEvent('pointermove', { clientX: 200 }))
    flushSync()
    expect(texts('[role=tooltip] > span')).toEqual([
        'Feb',
        'Sales: $30K',
        'Target: $20K',
    ])
})

// 52.68 — THE PLOT IS THE WHOLE CHART: the gridlines run from its left edge to its right, and the y
// labels end at that left edge, in the room the page keeps outside it. THE REVERT: keep a gutter for
// the labels inside the box — the gridlines start at 43.
test('the gridlines span the chart, and its y labels end where it begins', async () => {
    using _chart = await mount(LabelTheAxes({}))
    const grids = [...chart().querySelectorAll('[data-chart-grid]')]
    expect(grids).toHaveLength(4)
    for (const grid of grids) {
        expect(grid.getAttribute('x1')).toBe('0')
        expect(grid.getAttribute('x2')).toBe('600')
    }
    for (const label of chart().querySelectorAll(
        '[data-chart-tick][data-axis=y]',
    )) {
        expect(label.getAttribute('x')).toBe('0')
        expect(label.getAttribute('text-anchor')).toBe('end')
    }
})

import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import PointsOverLines from './PointsOverLines.abide'

const chart = () => document.querySelector('svg') as SVGSVGElement

// 52.78 — AN APP'S OWN MARKS OVER `chart`'S PARTS: a dot at every value, standing on the line the
// parts draw. THE REVERT: drop `{#for point of plot.points}` — no dot is drawn, where four are due.
test('every value is marked by a dot of its own, on the line — 52.78', async () => {
    using _chart = await mount(PointsOverLines({}))
    const dots = [...chart().querySelectorAll('circle[data-chart-point]')]
    expect(dots).toHaveLength(4)
    // The path's corners, which it writes to two places.
    const corners = [
        ...(
            chart().querySelector('[data-chart-line]')?.getAttribute('d') ?? ''
        ).matchAll(/(-?[\d.]+),(-?[\d.]+)/g),
    ].map((match) => [Number(match[1]), Number(match[2])])
    expect(corners).toHaveLength(4)
    for (const [at, dot] of dots.entries()) {
        expect([
            Number(dot.getAttribute('cx')),
            Number(dot.getAttribute('cy')),
        ]).toEqual(corners[at] as number[])
    }
})

import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import CurveALine from './CurveALine.abide'

// 52.105 — A LINE DECLARING `curve` BENDS THROUGH ITS VALUES: a cubic from each value to the next,
// each ending at a value. THE REVERT: drop `curve: true` — every edge is straight, and the line has no
// cubic in it.
test('a curved line bends through each of its values', async () => {
    using _chart = await mount(CurveALine({}))
    const d =
        document.querySelector('[data-chart-line]')?.getAttribute('d') ?? ''
    expect(d.match(/C/g)).toHaveLength(3)
    // Where each cubic ends: the values 10, 30, 20 and 40 across 600 by 240.
    const [start = '', ...cubics] = d.slice(1).split('C')
    const ends = [start, ...cubics.map((cubic) => cubic.split(' ')[2])]
    expect(ends).toEqual(['0,240', '200,80', '400,160', '600,0'])
})

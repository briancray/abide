import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import SharesOfATotal from './SharesOfATotal.abide'

// A slice's length along the ring and where it starts, both as shares of the ring (52.63).
function sweep(slice: SVGCircleElement) {
    const [length = 0, ring = 1] = slice.style.strokeDasharray
        .split(/[ ,]+/)
        .map(Number)
    return {
        share: length / ring,
        from: -Number(slice.style.strokeDashoffset) / ring,
    }
}

// 52.64, 52.65 — EACH FRUIT IS ITS SHARE OF THE RING, clockwise in order. THE REVERT: count each
// slice from the top — every `from` reads 0.
test('each slice sweeps its share of the ring, one after the other — 52.64, 52.65', async () => {
    using _ring = await mount(SharesOfATotal({}))
    const slices = [
        ...document.querySelectorAll<SVGCircleElement>('[data-pie-slice]'),
    ]
    expect(slices.map((slice) => slice.dataset.series)).toEqual(['0', '1', '2'])
    const shares = [66 / 130, 34 / 130, 30 / 130]
    let from = 0
    for (let at = 0; at < 3; at += 1) {
        const swept = sweep(slices[at] as SVGCircleElement)
        expect(swept.share).toBeCloseTo(shares[at] as number)
        expect(swept.from).toBeCloseTo(from)
        from += shares[at] as number
    }
})

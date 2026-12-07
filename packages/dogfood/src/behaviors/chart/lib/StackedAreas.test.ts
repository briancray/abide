import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import StackedAreas from './StackedAreas.abide'

// The points a path passes through, in order.
function points(series: number) {
    const d =
        document
            .querySelector(`[data-chart-area][data-series='${series}']`)
            ?.getAttribute('d') ?? ''
    return [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((match) => [
        Number(match[1]),
        Number(match[2]),
    ])
}

// 52.52 — A STACKED AREA CLOSES ONTO THE AREA UNDER IT, and through the middle month, where Pears has
// no value, at the height of what is under it. THE REVERT: drop `stack: true` — Pears closes down to
// the plot's floor at 240, where Apples' top is due.
test('each series stacks on the one before it, through a month it has no value', async () => {
    using _chart = await mount(StackedAreas({}))
    const apples = points(0)
    const pears = points(1)
    const applesTop = apples.slice(0, 3)
    const pearsFloor = pears.slice(3).reverse()
    expect(pearsFloor).toEqual(applesTop)
    expect(pears[1]).toEqual(applesTop[1] as number[])
    expect(apples.slice(3).every(([, y]) => y === 240)).toBe(true)
})

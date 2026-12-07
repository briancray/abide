import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import StackColumns from './StackColumns.abide'

const chart = () => document.querySelector('svg') as SVGSVGElement
// A column's place and size, read off the rect's own geometry (52.63).
function bars(series: number) {
    return [
        ...chart().querySelectorAll(
            `[data-chart-bar][data-series='${series}']`,
        ),
    ].map((bar) => ({
        x: Number(bar.getAttribute('x')),
        y: Number(bar.getAttribute('y')),
        width: Number(bar.getAttribute('width')),
        height: Number(bar.getAttribute('height')),
    }))
}
function toggle() {
    document.querySelector('button')?.click()
    flushSync()
}

// 52.37 — COLUMNS IN NO STACK STAND SIDE BY SIDE in their month's slot, each up from zero.
// THE REVERT: start `stacked` at `true` — Pears stands on Apples' x.
test('apples and pears stand side by side in each month', async () => {
    using _chart = await mount(StackColumns({}))
    const apples = bars(0)
    const pears = bars(1)
    expect(apples).toHaveLength(4)
    expect(pears).toHaveLength(4)
    for (let month = 0; month < 4; month += 1) {
        const left = apples[month] as (typeof apples)[0]
        const right = pears[month] as (typeof pears)[0]
        expect(right.x).toBeCloseTo(left.x + left.width)
        expect(left.y + left.height).toBe(240)
        expect(right.y + right.height).toBe(240)
    }
})

// 52.58 — STACKED, PEARS STANDS ON APPLES. THE REVERT: drop `stack` — Pears' foot is at 240 where
// Apples' top is due.
test('stacked, pears stands on top of apples in one column', async () => {
    using _chart = await mount(StackColumns({}))
    toggle()
    const apples = bars(0)
    const pears = bars(1)
    for (let month = 0; month < 4; month += 1) {
        const under = apples[month] as (typeof apples)[0]
        const over = pears[month] as (typeof pears)[0]
        expect(over.x).toBeCloseTo(under.x)
        expect(over.y + over.height).toBeCloseTo(under.y)
    }
})

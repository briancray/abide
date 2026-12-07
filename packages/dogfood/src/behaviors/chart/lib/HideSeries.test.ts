import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import HideSeries from './HideSeries.abide'

const lines = () =>
    [...document.querySelectorAll('[data-chart-line]')].map((line) =>
        line.getAttribute('data-series'),
    )
const marks = () =>
    [...document.querySelectorAll('p span')].map((mark) => mark.textContent)
function toggle() {
    document.querySelector('button')?.click()
    flushSync()
}

// 52.24 — A SERIES `series` NO LONGER ANSWERS IS NO LONGER DRAWN, and answered again it is drawn where
// the list puts it: after Apples. THE REVERT: give `series` the list rather than the function — Pears
// stays on the chart when it is hidden.
test('pears leaves the chart when hidden, and comes back in its place', async () => {
    using _chart = await mount(HideSeries({}))
    expect(lines()).toEqual(['0', '1'])
    toggle()
    expect(lines()).toEqual(['0'])
    expect(marks()).toEqual(['■ Apples'])
    toggle()
    expect(lines()).toEqual(['0', '1'])
    expect(marks()).toEqual(['■ Apples', '■ Pears'])
})

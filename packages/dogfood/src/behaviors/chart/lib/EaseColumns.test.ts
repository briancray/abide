import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount } from '@abide/harness/abide'
import { atMost } from '@abide/harness/gate'

import EaseColumns from './EaseColumns.abide'

const columns = () => [...document.querySelectorAll('[data-chart-bar]')]

// 52.62 — A TOGGLE MOVES THE COLUMNS IT HAS, so a CSS transition eases each from one place to the
// next: it creates no node, and every column is the element it was. THE REVERT: key the bars
// `key bar`, a record made fresh each run — 16 nodes where none are due, and not one column is the
// element it was.
test('stacking moves the columns rather than redrawing them', async () => {
    using _chart = await mount(EaseColumns({}))
    const before = columns()
    const pearsAt = before[4]?.getAttribute('y')
    const work = measure(() => {
        document.querySelector('button')?.click()
        flushSync()
    })
    atMost(work, { nodesCreated: 0 })
    const after = columns()
    expect(after).toHaveLength(8)
    expect(after.every((bar, at) => bar === before[at])).toBe(true)
    expect(after[4]?.getAttribute('y')).not.toBe(pearsAt)
})

import { expect, test } from 'bun:test'

import { mount, settled } from '@abide/harness/abide'

import ReadOnlyMonth from './ReadOnlyMonth.abide'

const days = () =>
    [...document.querySelectorAll('td')].map((day) => day.textContent)

// 52.82, 52.87 — THE DATE MATH WITHOUT THE KEYBOARD: whole weeks under the weekdays, in a table no
// key walks. The month is today's, so its length is read rather than written.
// THE REVERT: spread `day.cell` on each day, and the table is a grid a keyboard tabs into.
test('a month nobody picks from is a table of whole weeks no key walks', async () => {
    using _month = await mount(ReadOnlyMonth({}))
    await settled()
    expect(
        [...document.querySelectorAll('th')].map((day) => day.textContent),
    ).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
    expect(days().length % 7).toBe(0)
    expect(days()).toContain('1')
    expect(days()).toContain('28')
    expect(
        document.querySelectorAll('[role=gridcell], td[tabindex]'),
    ).toHaveLength(0)
})

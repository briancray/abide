import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount, settled } from '@abide/harness/abide'

import PageTheMonth from './PageTheMonth.abide'
import PickADay from './PickADay.abide'

const cell = (date: string) =>
    document.querySelector(`[role=gridcell][id$="-${date}"]`) as HTMLElement
const focused = () => (document.activeElement as HTMLElement).id.slice(-10)
const heading = () =>
    document.querySelector('[data-calendar-heading]')?.textContent
const selected = () =>
    [...document.querySelectorAll('p')].at(-1)?.textContent?.trim()
function press(key: string) {
    ;(document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true }),
    )
    flushSync()
}

// 52.82, 52.87 — A MONTH OF WHOLE WEEKS under a header row of weekdays. December 2026 starts on a
// Tuesday, so its grid opens on November's last two days.
test('the month is whole weeks under the weekdays, opening on the last month', async () => {
    using _calendar = await mount(PickADay({}))
    await settled()
    expect(heading()).toBe('December 2026')
    const headers = [...document.querySelectorAll('[role=columnheader]')]
    expect(headers.map((header) => header.textContent)).toEqual([
        'Sun',
        'Mon',
        'Tue',
        'Wed',
        'Thu',
        'Fri',
        'Sat',
    ])
    const rows = document.querySelectorAll('[data-calendar-week]')
    expect(rows).toHaveLength(5)
    expect(rows[0]?.querySelector('[role=gridcell]')?.id).toEndWith(
        '2026-11-29',
    )
    expect(cell('2026-11-29').hasAttribute('data-outside')).toBe(true)
    expect(cell('2026-12-01').hasAttribute('data-outside')).toBe(false)
})

// 52.86, 52.88, 52.90, 52.91 — THE KEYS MOVE THE DAY, the month following it, and Enter picks it.
// THE REVERT: drop the month following the active day, and focus stays on December 29th.
test('the arrows move the day focused into the next month, and Enter picks it', async () => {
    using _calendar = await mount(PickADay({}))
    await settled()
    expect(
        document.querySelectorAll('[role=gridcell][tabindex="0"]'),
    ).toHaveLength(1)
    cell('2026-12-01').focus()
    press('ArrowDown')
    press('ArrowDown')
    press('ArrowDown')
    expect(focused()).toBe('2026-12-22')
    press('Enter')
    expect(selected()).toBe('Selected: 2026-12-22')
    press('ArrowDown')
    press('ArrowDown')
    press('ArrowDown')
    expect(focused()).toBe('2027-01-12')
    expect(heading()).toBe('January 2027')
    press('Enter')
    expect(selected()).toBe('Selected: 2027-01-12')
})

// 52.92, 52.95 — A CLICK PICKS A DAY, marked on its cell.
// THE REVERT: a click that does not pick leaves Selected at 2026-12-15.
test('a click picks a day, marked selected on its cell', async () => {
    using _calendar = await mount(PickADay({}))
    await settled()
    expect(cell('2026-12-15').getAttribute('aria-selected')).toBe('true')
    cell('2026-12-20').click()
    flushSync()
    expect(selected()).toBe('Selected: 2026-12-20')
    expect(cell('2026-12-20').getAttribute('aria-selected')).toBe('true')
    expect(cell('2026-12-20').hasAttribute('data-selected')).toBe(true)
    expect(cell('2026-12-15').hasAttribute('data-selected')).toBe(false)
})

// 52.93 — THE BUTTONS PAGE THE MONTH, a month on and a month back.
test('the buttons page the month on and back', async () => {
    using _calendar = await mount(PageTheMonth({}))
    await settled()
    expect(heading()).toBe('December 2026')
    ;(document.querySelector('[data-calendar-next]') as HTMLElement).click()
    flushSync()
    expect(heading()).toBe('January 2027')
    expect(cell('2027-01-20').hasAttribute('data-outside')).toBe(false)
    ;(document.querySelector('[data-calendar-previous]') as HTMLElement).click()
    ;(document.querySelector('[data-calendar-previous]') as HTMLElement).click()
    flushSync()
    expect(heading()).toBe('November 2026')
})

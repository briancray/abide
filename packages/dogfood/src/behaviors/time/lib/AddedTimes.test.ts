import { afterEach, beforeEach, expect, setSystemTime, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount } from '@abide/harness/abide'
import { atMost } from '@abide/harness/gate'

import AddedTimes from './AddedTimes.abide'
import TitleInZone from './TitleInZone.abide'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

// The clock's timers, held rather than run, so a test moves time and fires what is due.
type Pending = { run: () => void; wait: number; cleared: boolean }
let timers: Pending[] = []
const realSet = globalThis.setTimeout
const realClear = globalThis.clearTimeout
const standing = () => timers.filter((timer) => !timer.cleared)

beforeEach(() => {
    setSystemTime(new Date('2026-11-18T12:04:00Z'))
    timers = []
    globalThis.setTimeout = ((run: () => void, wait: number) => {
        const timer = { run, wait, cleared: false }
        timers.push(timer)
        return timer
    }) as unknown as typeof setTimeout
    globalThis.clearTimeout = ((timer: Pending | undefined) => {
        if (timer !== undefined && typeof timer === 'object')
            timer.cleared = true
    }) as unknown as typeof clearTimeout
})

afterEach(() => {
    globalThis.setTimeout = realSet
    globalThis.clearTimeout = realClear
    setSystemTime()
})

const said = () =>
    [...document.querySelectorAll('li')].map((line) =>
        line.textContent?.replace(/\s+/g, ' ').trim(),
    )
const add = () => {
    document.querySelector('button')?.click()
    flushSync()
}

/** Moves the system clock on, and fires the clock's one timer as the browser would. */
function pass(milliseconds: number) {
    setSystemTime(new Date(Date.now() + milliseconds))
    const due = standing()
    for (const timer of due) {
        timer.cleared = true
        timer.run()
    }
    flushSync()
}

// 52.72 — A TIME READS HOW LONG AGO IT WAS, in a `<time>` a machine reads and a title with the date.
test('a time reads how long ago it was, and a new one now', async () => {
    using _added = await mount(AddedTimes({}))
    add()
    pass(3 * HOUR)
    expect(said()).toEqual(['Added 3 hours ago'])
    expect(document.querySelector('time')?.getAttribute('datetime')).toBe(
        '2026-11-18T12:04:00.000Z',
    )
    const work = measure(add)
    expect(said()).toEqual(['Added now', 'Added 3 hours ago'])
    // The new row alone: the one already there says what it said.
    atMost(work, { dataWrites: 1 })
})

test('the title is the full date, in the zone asked for', async () => {
    using _title = await mount(TitleInZone({}))
    expect(document.querySelector('time')?.getAttribute('title')).toBe(
        'Nov 18, 2026, 12:04 PM',
    )
})

// 52.73, 52.76 — ONE CLOCK TICKS EVERY TIME, when the soonest label turns, and a tick writes only
// the labels that turned. THE REVERT: read `Date.now()` in the label rather than the clock — the
// labels never move.
test('one clock moves every label, writing only those that turned', async () => {
    using _added = await mount(AddedTimes({}))
    add()
    pass(3 * HOUR)
    add()
    // Two times standing, one timer: the new "now" turns first, a minute on.
    expect(standing()).toHaveLength(1)
    expect(standing()[0]?.wait).toBe(MINUTE)
    const work = measure(() => pass(MINUTE))
    expect(said()).toEqual(['Added 1 minute ago', 'Added 3 hours ago'])
    atMost(work, { dataWrites: 1 })
    // An hour on, the three hours turn to four.
    pass(HOUR)
    expect(said()).toEqual(['Added 1 hour ago', 'Added 4 hours ago'])
    expect(standing()).toHaveLength(1)
})

// 52.73 — A TIME IS FOLLOWED WHILE ITS ELEMENT IS BOUND: two rows, one timer; the rows gone, none.
// THE REVERT: drop the disposer the `time` part's `bind:element` hands back — a timer stands for rows
// that are gone.
test('the clock follows a time while it stands, and stops with the last', async () => {
    const added = await mount(AddedTimes({}))
    add()
    add()
    expect(standing()).toHaveLength(1)
    added[Symbol.dispose]()
    expect(standing()).toHaveLength(0)
})

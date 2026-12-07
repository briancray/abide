import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import RedWhileLow from './RedWhileLow.abide'

const track = () => document.querySelector('[role=meter]') as HTMLElement

// 52.106, 52.108, 52.109 — THE FILL FOLLOWS THE VALUE, AND THE LEVEL TURNS LOW BELOW `low`.
// THE REVERT: read `value` once rather than through the getter, and the press leaves the fill at 60%.
test('the meter fills as far as its value reaches, and reads low below low — 52.106, 52.108, 52.109', async () => {
    using _meter = await mount(RedWhileLow({}))
    expect(track().getAttribute('aria-valuenow')).toBe('60')
    expect(track().getAttribute('aria-valuemax')).toBe('100')
    expect(track().getAttribute('aria-label')).toBe('Value')
    expect(track().firstElementChild?.getAttribute('style')).toBe(
        'inline-size:60%',
    )
    expect(track().getAttribute('data-level')).toBe('middle')
    ;(document.querySelector('button') as HTMLButtonElement).click()
    flushSync()
    expect(track().firstElementChild?.getAttribute('style')).toBe(
        'inline-size:40%',
    )
    expect(track().getAttribute('data-level')).toBe('low')
})

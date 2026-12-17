import { afterEach, expect, jest, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import OpenOnHover from './OpenOnHover.abide'

const name = () => document.querySelector('span') as HTMLElement
const card = () => document.querySelector('[popover]') as HTMLElement
const shown = () => card().matches(':popover-open')

function pointer(target: Element, type: string, pointerType = 'mouse') {
    target.dispatchEvent(new PointerEvent(type, { pointerType }))
    flushSync()
}

function wait(ms: number) {
    jest.advanceTimersByTime(ms)
    flushSync()
}

afterEach(() => jest.useRealTimers())

// 50.55 — THE REVERT: drop the timer from the anchor's `pointerenter`, and a pointer resting on Anchor
// opens nothing.
test('a mouse resting on the anchor opens the popover, and a touch does not — 50.55', async () => {
    jest.useFakeTimers()
    using _peek = await mount(OpenOnHover({}))
    pointer(name(), 'pointerenter', 'touch')
    wait(350)
    expect(shown()).toBe(false)
    pointer(name(), 'pointerenter')
    wait(100)
    expect(shown()).toBe(false)
    wait(250)
    expect(shown()).toBe(true)
    expect(name().getAttribute('aria-expanded')).toBe('true')
})

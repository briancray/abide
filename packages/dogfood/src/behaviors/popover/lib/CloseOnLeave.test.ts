import { afterEach, expect, jest, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import CloseOnLeave from './CloseOnLeave.abide'

const name = () => document.querySelector('span') as HTMLElement
const card = () => document.querySelector('[popover]') as HTMLElement
const shown = () => card().matches(':popover-open')

function pointer(target: Element, type: string) {
    target.dispatchEvent(new PointerEvent(type, { pointerType: 'mouse' }))
    flushSync()
}

function wait(ms: number) {
    jest.advanceTimersByTime(ms)
    flushSync()
}

afterEach(() => jest.useRealTimers())

// 50.56 — THE REVERT: drop the popover part's `pointerenter`, and moving from Anchor onto Card closes
// it under the pointer.
test('the popover stays while the pointer moves onto it, and closes once it has left both — 50.56', async () => {
    jest.useFakeTimers()
    using _peek = await mount(CloseOnLeave({}))
    pointer(name(), 'pointerenter')
    wait(350)
    expect(shown()).toBe(true)
    pointer(name(), 'pointerleave')
    pointer(card(), 'pointerenter')
    wait(250)
    expect(shown()).toBe(true)
    pointer(card(), 'pointerleave')
    wait(250)
    expect(shown()).toBe(false)
})

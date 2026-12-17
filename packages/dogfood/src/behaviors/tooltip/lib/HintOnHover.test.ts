import { afterEach, beforeEach, expect, jest, test } from 'bun:test'

import { flushSync, tooltip, watch } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import { press } from '../../../../tests/driveExamples.ts'
import HintOnHover from './HintOnHover.abide'
import MarkdownHint from './MarkdownHint.abide'

// The one popover every hint opens in is the root layout's, which the page shows as a fence. Here it
// stands as that layout stands it: `tooltip.host()`'s parts on a div, its html written into it.
let stopHost: (() => void) | undefined
beforeEach(() => {
    const hints = tooltip.host()
    const popover = document.body.appendChild(document.createElement('div'))
    popover.setAttribute('role', hints.hint.role)
    popover.setAttribute('popover', hints.hint.popover)
    const unbind = hints.hint['bind:element'](popover)
    const stopWrite = watch(() => {
        popover.innerHTML = hints.html ?? ''
        popover.toggleAttribute('data-open', hints.hint['data-open'] === '')
    })
    stopHost = () => {
        stopWrite()
        unbind()
        popover.remove()
    }
})
afterEach(() => {
    stopHost?.()
    jest.useRealTimers()
})

const anchor = () =>
    document.querySelector('[data-tooltip-anchor]') as HTMLElement
const tip = () => document.querySelector('[role=tooltip]') as HTMLElement

test('an item is described by its hint, with nothing written beside it', async () => {
    using _hint = await mount(HintOnHover({}))
    expect(anchor().getAttribute('aria-description')).toBe('Hint')
    // The host is the layout's; beside the item the example draws nothing.
    expect(
        anchor().parentElement?.querySelectorAll(
            ':scope > :not([role=tooltip])',
        ),
    ).toHaveLength(1)
    expect(document.querySelectorAll('[role=tooltip]')).toHaveLength(1)
})

test('focus opens the hint at once and Escape closes it', async () => {
    using _hint = await mount(HintOnHover({}))
    // A `focusin` that left focus elsewhere is not focus the browser shows (50.24).
    anchor().dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    flushSync()
    expect(tip().matches(':popover-open')).toBe(false)
    anchor().focus()
    flushSync()
    expect(tip().matches(':popover-open')).toBe(true)
    expect(tip().hasAttribute('data-open')).toBe(true)
    expect(tip().textContent).toBe('Hint')
    press('Escape', { on: document })
    expect(tip().matches(':popover-open')).toBe(false)
})

// 50.24 — a hint waits its 300 ms delay. THE REVERT: hand `openOnHover` a delay of 0 in `tooltip.tip`,
// and the hint is open halfway through the wait — `true` where `false` is due.
test('a pointer resting on an item opens its hint', async () => {
    jest.useFakeTimers()
    using _hint = await mount(HintOnHover({}))
    const item = anchor()
    item.dispatchEvent(
        new PointerEvent('pointerenter', { pointerType: 'mouse' }),
    )
    item.dispatchEvent(
        new PointerEvent('pointerleave', { pointerType: 'mouse' }),
    )
    jest.advanceTimersByTime(400)
    flushSync()
    expect(tip().matches(':popover-open')).toBe(false)
    item.dispatchEvent(
        new PointerEvent('pointerenter', { pointerType: 'mouse' }),
    )
    // Halfway through the wait: a timer of no delay has fired by now, and the hint's has not.
    jest.advanceTimersByTime(150)
    flushSync()
    expect(tip().matches(':popover-open')).toBe(false)
    jest.advanceTimersByTime(250)
    flushSync()
    expect(tip().matches(':popover-open')).toBe(true)
    expect(tip().textContent).toBe('Hint')
    item.dispatchEvent(
        new PointerEvent('pointerleave', { pointerType: 'mouse' }),
    )
    flushSync()
    expect(tip().matches(':popover-open')).toBe(false)
})

// 50.86, 50.87 — THE REVERT: write the host's `text` rather than its `html`, and the hint holds no
// heading — `undefined` where `Heading` is due.
test('a hint is markdown, shown with its heading and read without its marks', async () => {
    using _hint = await mount(MarkdownHint({}))
    expect(anchor().getAttribute('aria-description')).toBe('Heading\nBold text')
    anchor().focus()
    flushSync()
    expect(tip().querySelector('h6')?.textContent).toBe('Heading')
    expect(tip().querySelector('p')?.textContent).toBe('Bold text')
})

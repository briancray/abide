import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import DisabledSlice from './DisabledSlice.abide'

// 52.38, 52.39 — A CLICK ON A SLICE PICKS ITS FRUIT, save Bananas, which is marked. THE REVERT: drop
// the `disabled` check in `pick` — Bananas is picked.
test('a click picks a slice, and a disabled slice takes no pick — 52.38, 52.39', async () => {
    using _ring = await mount(DisabledSlice({}))
    const [apples, bananas] = [
        ...document.querySelectorAll<SVGCircleElement>('[data-pie-slice]'),
    ]
    const picked = () => document.querySelector('p')?.textContent
    bananas?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    flushSync()
    expect(picked()).toBe('Picked: none')
    expect(bananas?.hasAttribute('data-disabled')).toBe(true)
    apples?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    flushSync()
    expect(picked()).toBe('Picked: Apples')
    bananas?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    flushSync()
    expect(picked()).toBe('Picked: Apples')
})

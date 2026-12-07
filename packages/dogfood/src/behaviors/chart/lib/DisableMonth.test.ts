import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import DisableMonth from './DisableMonth.abide'

const chart = () => document.querySelector('svg') as SVGSVGElement
const picked = () => document.querySelector('p')?.textContent
function press(key: string) {
    chart().dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
    flushSync()
}
// Laid out 600 wide, a slot of 150 a month: a DOM with no layout measures every box as empty.
function click(clientX: number) {
    chart().getBoundingClientRect = () => new DOMRect(0, 0, 600, 240)
    chart().dispatchEvent(new MouseEvent('click', { clientX }))
    flushSync()
}

// 52.38 — A CLICK PICKS ITS MONTH, save the one `disabled` holds for. THE REVERT: drop `disabled` —
// March is picked too.
test('a click picks its month, and March takes no pick', async () => {
    using _chart = await mount(DisableMonth({}))
    expect(picked()).toBe('Picked: none')
    click(230)
    expect(picked()).toBe('Picked: Feb')
    click(380)
    expect(picked()).toBe('Picked: Feb')
})

// 52.70 — ENTER PICKS THE MONTH THE CROSSHAIR STANDS AT, as a click on it does, save the one `disabled`
// holds for. THE REVERT: drop `onpick` — the arrows move the crosshair and nothing is picked.
test('Enter picks the month the crosshair stands at, and March takes no pick', async () => {
    using _chart = await mount(DisableMonth({}))
    press('ArrowRight')
    press('ArrowRight')
    press('Enter')
    expect(picked()).toBe('Picked: Feb')
    press('ArrowRight')
    press('Enter')
    expect(picked()).toBe('Picked: Feb')
})

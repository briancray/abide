import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import SubmitBothEnds from './SubmitBothEnds.abide'
import TwoThumbs from './TwoThumbs.abide'

const thumbs = () =>
    [...document.querySelectorAll('[role=slider]')] as HTMLElement[]
const readout = () => document.querySelector('p')?.textContent
function press(thumb: HTMLElement, key: string) {
    thumb.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
    flushSync()
}
// Laid out 500 wide, five pixels a step: a DOM with no layout measures every box as empty.
function pointer(type: string, clientX: number) {
    const track = document.querySelector('[data-slider-track]') as HTMLElement
    track.getBoundingClientRect = () => new DOMRect(0, 0, 500, 20)
    track.dispatchEvent(
        new PointerEvent(type, { clientX, pointerId: 1, bubbles: true }),
    )
    flushSync()
}

// `slider`'S PARTS on the example's own markup: a group named by `label`, a track holding the span
// and two thumbs, each a slider whose keys write the bound value back. THE REVERT: drop
// `control.root` from the group, and it has no role or name.
test('the range is a group holding the track, the span and two thumbs the keys move', async () => {
    using _range = await mount(TwoThumbs({}))
    const group = document.querySelector('[role=group]') as HTMLElement
    expect(group.getAttribute('aria-label')).toBe('Range')
    expect(
        [...group.querySelectorAll('*')].flatMap((part) =>
            part
                .getAttributeNames()
                .filter((name) => name.startsWith('data-slider-'))
                .map((name) => name.slice('data-slider-'.length)),
        ),
    ).toEqual(['track', 'fill', 'thumb', 'thumb'])
    const low = thumbs()[0] as HTMLElement
    press(low, 'PageUp')
    expect(low.getAttribute('aria-valuenow')).toBe('30')
    expect(low.getAttribute('style')).toBe('left: 30%')
    expect(readout()).toBe('Value: 30 to 80')
})

// 51.85, 51.86 — EACH THUMB IS A SLIDER whose bounds are where the other stands. THE REVERT: give the
// low thumb `max` as its `aria-valuemax`, and it reads 100 where 70 is due.
test('each thumb is a slider bounded by the other', async () => {
    using _range = await mount(TwoThumbs({}))
    const [low, high] = thumbs() as [HTMLElement, HTMLElement]
    press(high, 'PageDown')
    expect(high.getAttribute('aria-valuenow')).toBe('70')
    expect(low.getAttribute('aria-valuemax')).toBe('70')
    expect(high.getAttribute('aria-valuemin')).toBe('20')
})

// 51.87 — THE ARROWS STEP by `step`, Page Up and Page Down a tenth of the way, Home and End to the
// ends — and 51.86, the low thumb stops at the high one. THE REVERT: drop the clamp to the other
// thumb, and End takes the low thumb past the high.
test('the keys step a thumb, and the low one stops at the high', async () => {
    using _range = await mount(TwoThumbs({}))
    const [low, high] = thumbs() as [HTMLElement, HTMLElement]
    press(low, 'ArrowRight')
    expect(low.getAttribute('aria-valuenow')).toBe('21')
    press(low, 'PageUp')
    expect(low.getAttribute('aria-valuenow')).toBe('31')
    press(high, 'Home')
    expect(high.getAttribute('aria-valuenow')).toBe('31')
    press(low, 'End')
    expect(low.getAttribute('aria-valuenow')).toBe('31')
    expect(readout()).toBe('Value: 31 to 31')
    press(high, 'End')
    expect(readout()).toBe('Value: 31 to 100')
})

// 51.88, 51.90 — THE POINTER TAKES THE THUMB NEARER IT and drags it while held, the range carrying
// `data-dragging` meanwhile. THE REVERT: always take the low thumb, and a press near the high end
// drags the low one there.
test('a press takes the nearer thumb, and dragging moves it', async () => {
    using _range = await mount(TwoThumbs({}))
    pointer('pointerdown', 450)
    expect(thumbs()[1]?.getAttribute('aria-valuenow')).toBe('90')
    expect(document.activeElement).toBe(thumbs()[1] as HTMLElement)
    expect(thumbs()[0]?.getAttribute('aria-valuenow')).toBe('20')
    const root = document.querySelector('[role=group]') as HTMLElement
    expect(root.hasAttribute('data-dragging')).toBe(true)
    pointer('pointermove', 300)
    expect(thumbs()[1]?.getAttribute('aria-valuenow')).toBe('60')
    pointer('pointerup', 300)
    expect(root.hasAttribute('data-dragging')).toBe(false)
    pointer('pointermove', 400)
    expect(thumbs()[1]?.getAttribute('aria-valuenow')).toBe('60')
    expect(readout()).toBe('Value: 20 to 60')
})

// 51.91 — EACH END IS A FIELD of the form it is in, low then high. THE REVERT: drop the two
// `control.end(…).input`s, and the form submits no amount.
test('a form holding the range submits both ends under its name', async () => {
    using _range = await mount(SubmitBothEnds({}))
    press(thumbs()[0] as HTMLElement, 'PageUp')
    ;(document.querySelector('button') as HTMLButtonElement).click()
    flushSync()
    expect(document.querySelector('p')?.textContent).toBe(
        'Submitted: amount=30, 80',
    )
})

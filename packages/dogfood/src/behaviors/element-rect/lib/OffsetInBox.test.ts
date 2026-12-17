import { afterEach, beforeEach, expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import { queuedFrames } from '../../../../tests/driveExamples.ts'
import OffsetInBox from './OffsetInBox.abide'

// The emulator lays nothing out: the box's top is answered here, scrolled up the viewport by
// `scrolled`, and the item 40px below it. Frames run when the test says.
const frames = queuedFrames()
const frame = () => frames.frame(0)
let scrolled = 0
const nativeRect = Element.prototype.getBoundingClientRect
beforeEach(() => {
    scrolled = 0
    Element.prototype.getBoundingClientRect = function (this: Element) {
        const top = (this.tagName === 'DIV' ? 100 : 140) - scrolled
        return {
            x: 0,
            y: top,
            top,
            left: 0,
            right: 200,
            bottom: top + 40,
            width: 200,
            height: 40,
        } as DOMRect
    }
})
afterEach(() => {
    Element.prototype.getBoundingClientRect = nativeRect
})
const read = (label: string) =>
    [...document.querySelectorAll('p')].find((line) =>
        line.textContent?.startsWith(label),
    )?.textContent

// 32.84, 32.110 — TWO RECTANGLES, SUBTRACTED: each is in the viewport, so the difference is where
// one sits inside the other, the same however far the page has scrolled.
// THE REVERT: show `item.top` as Offset, and Offset moves with every scroll (140 -> -160).
test('an element is measured from the top of another, not the viewport — 32.84, 32.110', async () => {
    using _offset = await mount(OffsetInBox({}))
    frame()
    expect(read('Item top')).toBe('Item top: 140')
    expect(read('Offset')).toBe('Offset: 40')
    scrolled = 300
    window.dispatchEvent(new Event('scroll'))
    frame()
    expect(read('Item top')).toBe('Item top: -160')
    expect(read('Offset')).toBe('Offset: 40')
})

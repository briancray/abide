import { afterAll, expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import CutLongText from './CutLongText.abide'

// The emulator lays nothing out: a paragraph answers the heights of one holding six lines in a box
// three lines tall, and the resize observer delivers as an element is observed.
const native = globalThis.ResizeObserver
class Delivering {
    deliver: (entries: { target: Element }[]) => void
    constructor(deliver: (entries: { target: Element }[]) => void) {
        this.deliver = deliver
    }
    observe(target: Element): void {
        queueMicrotask(() => this.deliver([{ target }]))
    }
    unobserve(): void {}
    disconnect(): void {}
}
Object.assign(globalThis, { ResizeObserver: Delivering })
Object.defineProperties(HTMLParagraphElement.prototype, {
    scrollHeight: { configurable: true, get: () => 144 },
    clientHeight: { configurable: true, get: () => 72 },
})
afterAll(() => {
    Object.assign(globalThis, { ResizeObserver: native })
    delete (HTMLParagraphElement.prototype as { scrollHeight?: number })
        .scrollHeight
    delete (HTMLParagraphElement.prototype as { clientHeight?: number })
        .clientHeight
})

// THE REVERT: drop `text.text` from the paragraph, and it carries no line clamp to cut it.
test('text longer than its lines is cut, and its button shows the rest', async () => {
    using _text = await mount(CutLongText({}))
    await Bun.sleep(0)
    flushSync()
    const text = document.querySelector('p') as HTMLElement
    expect(text.getAttribute('style')).toContain('-webkit-line-clamp:3')
    const more = document.querySelector('button') as HTMLButtonElement
    expect(more.textContent).toBe('Show more')
    more.click()
    flushSync()
    expect(text.hasAttribute('style')).toBe(false)
    expect(document.querySelector('button')?.textContent).toBe('Show less')
    more.click()
    flushSync()
    expect(text.getAttribute('style')).toContain('-webkit-line-clamp:3')
})

import { expect, test } from 'bun:test'

import { mount, settled } from '@abide/harness/abide'

import FadeEdges from './FadeEdges.abide'

// The DOM a test mounts in lays nothing out, so the list is given the geometry a browser would:
// 96px tall over 24px an item, scrolled to `top`.
function laidOut(list: HTMLElement) {
    const scrolled = { top: 0 }
    const define = (name: string, get: () => number) =>
        Object.defineProperty(list, name, { get, configurable: true })
    define('clientHeight', () => 96)
    define('scrollHeight', () => list.children.length * 24)
    define('scrollTop', () => scrolled.top)
    return scrolled
}

const frame = () =>
    new Promise((done) => requestAnimationFrame(() => done(undefined)))

// 32.101, 32.103 — THE ITEMS PAST THE LIST'S HEIGHT MARK ITS BOTTOM, and scrolling to the end moves
// the mark to its top. THE REVERT: drop `{...scrollEdges()}`; the list carries no
// `data-scrollable` and nothing fades.
test("items past the list's height mark its bottom, and scrolling to the end its top", async () => {
    using _items = await mount(FadeEdges({}))
    const list = document.querySelector('ol') as HTMLElement
    const scrolled = laidOut(list)
    list.dispatchEvent(new Event('scroll'))
    await settled()
    await frame()
    expect(list.children.length).toBeGreaterThan(4)
    expect(list.dataset.scrollable).toBe('bottom')
    scrolled.top = list.children.length * 24 - 96
    list.dispatchEvent(new Event('scroll'))
    await frame()
    expect(list.dataset.scrollable).toBe('top')
})

import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import SeenOnce from './SeenOnce.abide'

// The DOM a test mounts in computes no intersections, so the viewport's observer is one this test
// delivers through, installed before the mount makes it.
const viewport = {
    observed: new Set<Element>(),
    deliver: undefined as
        | ((entries: { target: Element; isIntersecting: boolean }[]) => void)
        | undefined,
}
globalThis.IntersectionObserver = class {
    constructor(deliver: typeof viewport.deliver) {
        viewport.deliver = deliver
    }
    observe(element: Element) {
        viewport.observed.add(element)
    }
    unobserve(element: Element) {
        viewport.observed.delete(element)
    }
    disconnect() {
        viewport.observed.clear()
    }
} as unknown as typeof IntersectionObserver

const scrolled = (isIntersecting: boolean) => {
    const target = [...document.querySelectorAll('p')].find(
        (line) => line.textContent === 'Target',
    ) as Element
    viewport.deliver?.([{ target, isIntersecting }])
    flushSync()
}
const seen = () =>
    [...document.querySelectorAll('p')].find((line) =>
        line.textContent?.startsWith('Seen'),
    )?.textContent

// 32.100 — `once` STOPS READING AT THE FIRST SIGHT: the target is unobserved once seen, so scrolling
// it away again leaves Seen true. THE REVERT: drop `once: true`; the target is still observed after
// it is seen, 1 element where 0 are, and Seen falls back to false.
test('once an element has been seen, it stays seen when scrolled away — 32.100', async () => {
    using _seen = await mount(SeenOnce({}))
    scrolled(false)
    expect(seen()).toBe('Seen: false')
    scrolled(true)
    expect(seen()).toBe('Seen: true')
    expect(viewport.observed.size).toBe(0)
    scrolled(false)
    expect(seen()).toBe('Seen: true')
})

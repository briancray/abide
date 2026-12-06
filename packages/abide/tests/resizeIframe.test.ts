// 53.113-53.115 — AN `<iframe>` AS TALL AS THE DOCUMENT IT HOLDS. The emulator loads no page an
// `<iframe>` names (43.39) and lays nothing out, so the frame's document is put in here and the
// observer's deliveries are made by hand; the work is counted — heights written, roots observed.
// Whether a real browser's frame lands at its content's height is `e2e/resizeIframe.spec.ts`'s.

import { afterEach, expect, test } from 'bun:test'

import { resizeIframe } from '#shared/element/resizeIframe.ts'

import { bindPart } from './bindPart.ts'

type Delivery = (entries: unknown[], observer: unknown) => void
const observers: ResizeStandIn[] = []
class ResizeStandIn {
    deliver: Delivery
    observed: Element[] = []
    constructor(deliver: Delivery) {
        this.deliver = deliver
        observers.push(this)
    }
    observe(element: Element): void {
        this.observed.push(element)
    }
    unobserve(): void {}
    disconnect(): void {
        this.observed = []
    }
}
Object.assign(globalThis, { ResizeObserver: ResizeStandIn })

// A frame left unconnected, its document swapped as a navigation swaps it and its height writes
// counted: the emulator throws on loading any page into a connected one, `about:blank` included.
function framed(src = ''): {
    frame: HTMLIFrameElement
    holds: (inside: Document | null) => void
    writes: () => number
} {
    const frame = document.createElement('iframe')
    let current: Document | null = document.implementation.createHTMLDocument()
    let height = ''
    let writes = 0
    Object.defineProperty(frame, 'contentDocument', { get: () => current })
    Object.defineProperty(frame, 'src', { value: src })
    Object.defineProperty(frame, 'style', {
        value: {
            get height() {
                return height
            },
            set height(value: string) {
                writes += 1
                height = value
            },
        },
    })
    return {
        frame,
        holds: (inside) => {
            current = inside
        },
        writes: () => writes,
    }
}

// The last observer's delivery of `height` for the root it watches.
function resize(height: number): void {
    const observer = observers.at(-1) as ResizeStandIn
    observer.deliver(
        [
            {
                target: observer.observed[0],
                borderBoxSize: [{ blockSize: height, inlineSize: 300 }],
                contentRect: { height },
            },
        ],
        observer,
    )
}

const stops: (() => void)[] = []
afterEach(() => {
    for (const stop of stops.splice(0)) stop()
    observers.length = 0
})

// 53.113 — EACH NEW HEIGHT IS WRITTEN ONCE, and one the frame already has writes nothing.
// THE REVERT: drop `if (height === fitted.height) return`; the repeat writes, 2 -> 3.
test('the frame takes its document root’s height, once per change — 53.113', () => {
    const { frame, writes } = framed()
    stops.push(bindPart(resizeIframe(), frame))
    expect(frame.style.height).toBe('')
    resize(240)
    expect(frame.style.height).toBe('240px')
    resize(240)
    resize(410)
    expect(frame.style.height).toBe('410px')
    expect(writes()).toBe(2)
})

// 53.114 — A LOAD SWAPS THE ROOT WATCHED: the old document's observer stops, the new one's root is
// observed. THE REVERT: drop the `load` listener; the second document is never observed, 2 -> 1.
test('a load watches the new document’s root and stops watching the old — 53.114', () => {
    const { frame, holds } = framed()
    stops.push(bindPart(resizeIframe(), frame))
    const first = observers.at(-1) as ResizeStandIn
    const next = document.implementation.createHTMLDocument()
    holds(next)
    frame.dispatchEvent(new Event('load'))
    expect(observers.length).toBe(2)
    expect(first.observed).toEqual([])
    expect((observers.at(-1) as ResizeStandIn).observed).toEqual([
        next.documentElement,
    ])
    // A delivery the old observer had in flight writes nothing.
    first.deliver(
        [{ target: null, borderBoxSize: [{ blockSize: 99, inlineSize: 1 }] }],
        first,
    )
    expect(frame.style.height).toBe('')
})

// 32.83 — the binding's Disposer stops observing.
test('unbinding stops observing the frame’s document — 32.83', () => {
    const { frame } = framed()
    const stop = bindPart(resizeIframe(), frame)
    const observer = observers.at(-1) as ResizeStandIn
    stop()
    expect(observer.observed).toEqual([])
    frame.dispatchEvent(new Event('load'))
    expect(observers.length).toBe(1)
})

// 32.92 — one frame takes one resizeIframe.
test('a second resizeIframe on one frame throws — 32.92', () => {
    const { frame } = framed()
    stops.push(bindPart(resizeIframe(), frame))
    expect(() => bindPart(resizeIframe(), frame)).toThrow('RULEBOOK 32.92')
})

// 53.115 — A DOCUMENT THAT CANNOT BE READ WARNS ONCE PER ADDRESS, and leaves the frame's height alone.
// THE REVERT: drop the `warnOnce`; nothing is warned, 1 -> 0.
test('a frame of another origin warns once per address — 53.115', async () => {
    const warned: string[] = []
    const warn = console.warn
    console.warn = (...args: unknown[]): void => {
        const line = args.join(' ')
        if (line.includes('abide:parts')) warned.push(line)
    }
    try {
        const { frame, holds } = framed('https://elsewhere.example/embed')
        holds(null)
        stops.push(bindPart(resizeIframe(), frame))
        frame.dispatchEvent(new Event('load'))
        const second = framed('https://elsewhere.example/embed')
        second.holds(null)
        stops.push(bindPart(resizeIframe(), second.frame))
    } finally {
        console.warn = warn
    }
    expect(warned.length).toBe(1)
    expect(warned[0]).toContain('RULEBOOK 53.115')
    expect(observers.length).toBe(0)
})

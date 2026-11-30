// 51.58-51.64, 51.95-51.97, 51.166, 51.206-51.208 — THE ITEMS OF A LONG LIST THAT ARE IN VIEW, measured from the markup they
// sit in. The emulator lays nothing out, so the test is the browser: it delivers each resize the shared
// observer would, runs each frame a browser would, and says where the host stands as the view scrolls.
// What a keyed `{#for}` over `shown` renders is the CRM's tests', which mount one.

import { afterEach, beforeEach, expect, test } from 'bun:test'

import { flushSync, reactive, virtualList } from '#shared'

const heard: ResizeObserverCallback[] = []
const frames: FrameRequestCallback[] = []
const ORIGINAL = {
    observer: globalThis.ResizeObserver,
    frame: globalThis.requestAnimationFrame,
}
beforeEach(() => {
    heard.length = 0
    frames.length = 0
    globalThis.ResizeObserver = class {
        constructor(callback: ResizeObserverCallback) {
            heard.push(callback)
        }
        observe() {}
        unobserve() {}
        disconnect() {}
    }
    globalThis.requestAnimationFrame = (callback) => {
        frames.push(callback)
        return frames.length
    }
})
afterEach(() => {
    globalThis.ResizeObserver = ORIGINAL.observer
    globalThis.requestAnimationFrame = ORIGINAL.frame
    document.body.replaceChildren()
})

/** Delivers `target`'s size as the shared observer does once the browser has laid it out. */
function laidOut(target: Element, inline: number, block: number): void {
    const entry = {
        target,
        contentRect: { width: inline, height: block },
        borderBoxSize: [{ inlineSize: inline, blockSize: block }],
    } as unknown as ResizeObserverEntry
    for (const callback of heard) callback([entry], {} as ResizeObserver)
    flushSync()
}

/** Runs the frames a browser would, and the work they wake. */
function frame(): void {
    const due = frames.splice(0)
    for (const callback of due) callback(0)
    flushSync()
}

const NUMBERS = Array.from({ length: 1000 }, (_, index) => index)

/** A scroller 300 pixels tall holding the host at its top, the host's gaps set as its CSS would. */
function standing(list: ReturnType<typeof virtualList<number>>) {
    const scroller = document.createElement('div')
    scroller.style.overflowY = 'auto'
    const host = document.createElement('div')
    host.style.columnGap = '20px'
    host.style.rowGap = '10px'
    scroller.append(host)
    document.body.append(scroller)
    Object.defineProperty(scroller, 'clientHeight', { get: () => 300 })
    scroller.getBoundingClientRect = () => ({ top: 0 }) as DOMRect
    host.getBoundingClientRect = () => ({ top: -scroller.scrollTop }) as DOMRect
    const went: number[] = []
    scroller.scrollTo = ((to: ScrollToOptions) => {
        went.push(to.top ?? 0)
    }) as typeof scroller.scrollTo
    const stopHost = (
        list.host['bind:element'] as (element: Element) => () => void
    )(host)
    // The items `shown` names, each bound as a keyed `{#for}` would bind it.
    const bound = new Map<number, { element: Element; stop: () => void }>()
    const render = (): void => {
        const wanted = new Set(list.shown.map((entry) => entry.index))
        for (const [index, each] of bound)
            if (!wanted.has(index)) {
                each.stop()
                bound.delete(index)
            }
        for (const entry of list.shown) {
            if (bound.has(entry.index)) continue
            const element = document.createElement('div')
            host.append(element)
            const stop = (
                list.item(entry)['bind:element'] as (
                    element: Element,
                ) => () => void
            )(element)
            bound.set(entry.index, { element, stop })
            // The browser lays a rendered item out, and the observer says so.
            if (measuring) laidOut(element, 100, 50)
        }
    }
    let measuring = false
    const scrolled = (top: number): void => {
        scroller.scrollTop = top
        scroller.dispatchEvent(new Event('scroll'))
        frame()
        render()
    }
    // Laid out: the host 400 wide, each item 100 by 50, as the browser would report them.
    const layOut = (): void => {
        measuring = true
        laidOut(host, 400, 2000)
        render()
        for (const { element } of bound.values()) laidOut(element, 100, 50)
        frame()
        render()
    }
    // Unbound as the page leaving would unbind it, so the shared observer is let go.
    const stop = (): void => {
        for (const each of bound.values()) each.stop()
        bound.clear()
        stopHost()
    }
    return {
        scroller,
        host,
        went,
        render,
        scrolled,
        bound,
        layOut,
        stop,
        stopHost,
    }
}

const indices = (list: ReturnType<typeof virtualList<number>>) =>
    list.shown.map((entry) => entry.index)

// THE REVERT: read the host's size or the scroller as the host is bound, and the bind is a layout read
// — or answer nothing until measured, and the server writes an empty list.
test('the first items render until a measurement, on a server as in a browser — 51.60', () => {
    const list = virtualList({ items: NUMBERS, initial: 10 })
    expect(indices(list)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    const { stop } = standing(list)
    expect(indices(list).length).toBe(10)
    stop()
})

// THE REVERT: take one item a row whatever the host's width, and the 400-pixel host lists 9 items in
// view where 27 are due.
test('rows hold what fits across the host and are as tall as the items measured, gaps counted — 51.58, 51.59, 51.61, 51.62', () => {
    const list = virtualList({ items: NUMBERS, initial: 10, overscan: 3 })
    const { host, layOut, render, scrolled, stop } = standing(list)
    layOut()
    // (400 + 20) / (100 + 20) fits 3 a row; a row is 50 + 10 tall; 300 pixels show 6 rows, 3 past.
    expect(indices(list)).toEqual(Array.from({ length: 27 }, (_, at) => at))
    scrolled(600)
    // Row 10 first in view: rows 7 to 19, items 21 to 56.
    expect([list.shown[0]?.index, list.shown.at(-1)?.index]).toEqual([21, 56])
    // 51.62 — the rows left out are the host's block padding.
    expect([host.style.paddingBlockStart, host.style.paddingBlockEnd]).toEqual([
        `${7 * 60}px`,
        `${(334 - 19) * 60}px`,
    ])
    // A narrower host — a breakpoint — fits two a row, with nothing handed in.
    laidOut(host, 250, 2000)
    frame()
    render()
    expect(list.shown[0]?.index).toBe(14)
    stop()
})

// THE REVERT: leave `firstRow` to the scroll event, and the item is not in `shown` until the scroll lands.
test('scrollTo puts the item at the top of the view, and it is shown before the scroll lands — 51.63', () => {
    const list = virtualList({ items: NUMBERS, initial: 10 })
    const { layOut, went, stop } = standing(list)
    layOut()
    list.scrollTo(500)
    flushSync()
    // Row 166 of 3 a row, 60 pixels each.
    expect(went).toEqual([166 * 60])
    expect(indices(list)).toContain(500)
    stop()
})

// THE REVERT: read `current` off the first item rendered rather than the first in view, and the
// overscan above holds it in the section before.
test('sections start where their first item does, the one in view is current, and an empty one is disabled — 51.64, 51.95, 51.96, 51.166', () => {
    const list = virtualList({
        items: NUMBERS,
        initial: 10,
        section: (n) => String(Math.floor(n / 100)),
        labels: ['0', '1', '2', 'none'],
    })
    const { layOut, scrolled, went, stop } = standing(list)
    layOut()
    const [zero, one, two, none] = list.sections.all as [
        { label: string; index: number },
        { label: string; index: number },
        { label: string; index: number },
        { label: string; index: number },
    ]
    expect([zero, one, two, none]).toEqual([
        { label: '0', index: 0 },
        { label: '1', index: 100 },
        { label: '2', index: 200 },
        { label: 'none', index: -1 },
    ])
    expect(list.sections.current).toBe('0')
    // Row 34, three a row: item 102, in section 1 — the overscan above it still in section 0.
    scrolled(34 * 60)
    expect(list.sections.current).toBe('1')
    expect(list.sections.jump(one)['aria-current']).toBe('true')
    ;(list.sections.jump(two).onclick as () => void)()
    expect(went.at(-1)).toBe(66 * 60)
    expect(list.sections.jump(none).disabled).toBe(true)
    stop()
})

// THE REVERT: call `derive` from the host's listener, and the padding reads the narrower layout's before
// its frame. Out of `scrollTo`, and the jump lands by three items a row.
test('a delivery changes nothing until its frame, and a jump before it lands by what it delivered — 51.206, 51.63', () => {
    const list = virtualList({ items: NUMBERS, initial: 10 })
    const { host, layOut, went, stop } = standing(list)
    layOut()
    const before = [indices(list), host.style.paddingBlockEnd]
    laidOut(host, 250, 2000)
    expect([indices(list), host.style.paddingBlockEnd]).toEqual(before)
    list.scrollTo(500)
    // Row 250 of 2 a row, 60 pixels each.
    expect(went).toEqual([250 * 60])
    stop()
})

// THE REVERT: read `current` off `firstRow`, and it is '0' at the landing; set `firstRow`
// to the row past the padding, and `shown` starts two rows late.
test('current is the section past the scroll padding, and shown still holds the rows it covers — 51.64, 51.58', () => {
    const list = virtualList({
        items: NUMBERS,
        initial: 10,
        overscan: 0,
        section: (n) => String(Math.floor(n / 99)),
    })
    const { scroller, layOut, scrolled, stop } = standing(list)
    scroller.style.scrollPaddingTop = '88px'
    layOut()
    // Row 33, three a row, is section 1's first, landed half a pixel short of the padding.
    scrolled(33 * 60 - 88 - 0.5)
    expect(list.sections.current).toBe('1')
    expect(list.shown[0]?.index).toBe(31 * 3)
    stop()
})

// THE REVERT: keep the index alone, and an item put before it hands the mark to the item now there.
test('an item jumped to is let go once another stands at its index — 51.207', () => {
    const items = reactive(NUMBERS)
    const list = virtualList({
        items: () => items.get(),
        initial: 10,
        section: (n) => String(Math.floor(n / 100)),
    })
    const { layOut, stop } = standing(list)
    layOut()
    list.scrollTo(200)
    expect(list.sections.current).toBe('2')
    items.set(NUMBERS.slice(50))
    flushSync()
    expect(list.sections.current).toBe('0')
    stop()
})

// THE REVERT: take the distance in the frame the sizes are derived, and the layout switched lets it go.
test('a layout switched after a jump keeps its section, and a scroll of half a row from there does not — 51.208', () => {
    const list = virtualList({
        items: NUMBERS,
        initial: 10,
        section: (n) => String(Math.floor(n / 100)),
    })
    const { scroller, host, layOut, scrolled, stop } = standing(list)
    Object.defineProperty(scroller, 'scrollHeight', { get: () => 40_000 })
    layOut()
    // Item 200 is mid-row: row 66 begins with 198, of section 1.
    list.scrollTo(200)
    scrolled(66 * 60)
    expect(list.sections.current).toBe('2')
    // Two a row: its row is 100 now, and nothing moved the scroll.
    laidOut(host, 250, 2000)
    frame()
    frame()
    expect(list.sections.current).toBe('2')
    scrolled(66 * 60 - 29)
    expect(list.sections.current).toBe('2')
    scrolled(66 * 60 - 31)
    expect(list.sections.current).toBe('1')
    stop()
})

// THE REVERT: have `derive` hand back whether it changed, and the jump's own call loses it to the frame's.
test('a jump before the frame of a layout switched keeps its section — 51.208, 51.206', () => {
    const list = virtualList({
        items: NUMBERS,
        initial: 10,
        section: (n) => String(Math.floor(n / 100)),
    })
    const { scroller, host, layOut, stop } = standing(list)
    Object.defineProperty(scroller, 'scrollHeight', { get: () => 40_000 })
    layOut()
    laidOut(host, 250, 2000)
    list.scrollTo(200)
    // The scroll lands before the frame, and the rows at that frame's layout put it 100 pixels off.
    scroller.scrollTop = 100 * 60
    frame()
    scroller.scrollTop = 100 * 60 - 100
    frame()
    expect(list.sections.current).toBe('2')
    stop()
})

// THE REVERT, right to left: scroll by `to` rather than `0 - to`, and the first jump goes to 16000; read
// `scrollLeft` as it is, and the second goes elsewhere. Swap no gap in `derive`, and either way fails.
test('a list run across pads its inline sides, and scrolls from the side it starts at — 51.209', () => {
    for (const direction of ['ltr', 'rtl']) {
        const list = virtualList({
            items: NUMBERS,
            initial: 10,
            overscan: 0,
            axis: 'x',
        })
        const scroller = document.createElement('div')
        scroller.style.overflowX = 'auto'
        scroller.style.direction = direction
        const host = document.createElement('div')
        host.style.columnGap = '10px'
        scroller.append(host)
        document.body.append(scroller)
        let left = 0
        Object.defineProperty(scroller, 'scrollLeft', { get: () => left })
        Object.defineProperty(scroller, 'clientWidth', { get: () => 300 })
        scroller.getBoundingClientRect = () =>
            ({ left: 0, right: 300 }) as DOMRect
        host.getBoundingClientRect = () =>
            ({ left: -left, right: 300 - left }) as DOMRect
        const went: ScrollToOptions[] = []
        scroller.scrollTo = ((to: ScrollToOptions) => {
            went.push(to)
        }) as typeof scroller.scrollTo
        const bind = (part: Record<string, unknown>, element: Element) =>
            (part['bind:element'] as (element: Element) => () => void)(element)
        const stopHost = bind(list.host, host)
        const item = document.createElement('div')
        const stopItem = bind(list.item({ item: 0, index: 0, key: '0' }), item)
        // Two a column of 50 tall, 30 wide: 500 columns, 40 apart.
        laidOut(host, 20_000, 100)
        laidOut(item, 30, 50)
        frame()
        const sign = direction === 'rtl' ? -1 : 1
        list.scrollTo(801)
        expect(went).toEqual([{ left: sign * 400 * 40, behavior: 'auto' }])
        left = sign * 4000
        scroller.dispatchEvent(new Event('scroll'))
        frame()
        // Column 100 first: nine columns fit 300 pixels from anywhere in one.
        expect([list.shown[0]?.index, list.shown.at(-1)?.index]).toEqual([
            200, 217,
        ])
        expect([
            host.style.paddingInlineStart,
            host.style.paddingInlineEnd,
            host.style.paddingBlockStart,
        ]).toEqual(['4000px', `${(500 - 109) * 40}px`, ''])
        // From where it stands now, to the same place.
        list.scrollTo(801)
        expect(went.at(-1)?.left).toBe(sign * 400 * 40)
        stopItem()
        stopHost()
    }
})

// THE REVERT: leave `turned` unset, and the jump down goes to the scroller across.
test('a list turned with nothing resized follows what scrolls it the other way — 51.209', () => {
    const axis = reactive<'x' | 'y'>('x')
    const list = virtualList({
        items: NUMBERS,
        initial: 10,
        axis: () => axis.get(),
    })
    const went: string[] = []
    const scroller = (name: string, overflow: string) => {
        const element = document.createElement('div')
        element.style.cssText = overflow
        element.scrollTo = () => went.push(name)
        return element
    }
    const down = scroller('down', 'overflow-y: auto')
    const across = scroller('across', 'overflow-x: auto')
    const host = document.createElement('div')
    document.body.append(down)
    down.append(across)
    across.append(host)
    const stop = (
        list.host['bind:element'] as (element: Element) => () => void
    )(host)
    laidOut(host, 400, 100)
    list.scrollTo(1)
    axis.set('y')
    flushSync()
    frame()
    list.scrollTo(1)
    expect(went).toEqual(['across', 'down'])
    stop()
})

// THE REVERT: take a row as `estimate` long in `scrollTo`, `padding` or `read`, and each reads 48 a row; peek
// `starts` in `padding`, and an item opened leaves it; keep `starts` from scheduling, and no frame is due.
test('each row is as long as `size` says, read live and never measured — 51.210', () => {
    const open = reactive(5)
    let asked = 0
    const list = virtualList({
        items: NUMBERS,
        initial: 10,
        overscan: 0,
        size: (n) => {
            asked += 1
            return n === open.get() ? 190 : 40
        },
    })
    const { scroller, host, layOut, scrolled, went, stop } = standing(list)
    layOut()
    // 50 a row with its gap, the open one 200.
    list.scrollTo(100)
    expect(went).toEqual([100 * 50 + 150])
    scrolled(150)
    // Rows 3 and 4, and the open one to 450: the view ends there, at row 6's first pixel.
    expect(indices(list)).toEqual([3, 4, 5, 6])
    const before = asked
    scrolled(5150)
    expect(asked).toBe(before)
    expect([list.shown[0]?.index, host.style.paddingBlockStart]).toEqual([
        100,
        '5150px',
    ])
    // Opened past the view: what is before it is shorter by what the last one gives back.
    open.set(900)
    flushSync()
    expect(asked).toBe(before + NUMBERS.length)
    expect(host.style.paddingBlockStart).toBe('5000px')
    expect(frames.length).toBe(1)
    frame()
    expect(list.shown[0]?.index).toBe(Math.floor(scroller.scrollTop / 50))
    stop()
})

// THE REVERT: keep the host and the scroll listener past the disposer, and a scroll after it moves the
// list.
test('an unbound host follows nothing — 51.97', () => {
    const list = virtualList({ items: NUMBERS, initial: 10 })
    const { layOut, scrolled, stop } = standing(list)
    layOut()
    const before = indices(list)
    stop()
    scrolled(6000)
    expect(indices(list)).toEqual(before)
})

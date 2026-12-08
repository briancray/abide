// 51.58-51.64, 51.95-51.97, 51.166, 51.206-51.210 — THE ITEMS OF A LONG LIST THAT ARE IN VIEW, as parts spread on the app's
// own markup: a list, a CSS grid, rows that wrap — laid out by the app's CSS, and measured rather than
// described. The host's width and the items as they render say how many items a row holds and how tall
// a row is, so a breakpoint, a layout switched or a font loaded re-derives both with nothing handed in.
//
// `axis: 'x'` RUNS THE LIST ACROSS, and everything here is said of a list running down: across, a row is
// a column, its height is its width, the host's width is its height, and its block padding its inline.
//
// THE ROWS LEFT OUT ARE THE HOST'S BLOCK PADDING, not spacer elements: a spacer in a grid takes a cell,
// and padding leaves every layout as it is. The host's own block padding is therefore the list's.
//
// NOTHING IS READ AT BIND (32.82): sizes arrive from the shared resize observer once the browser has
// laid things out, the scroller is found at the first of them, and a scroll is read once a frame. Until
// the first measurement, `shown` is the first `initial` items, on a server as in a browser.
//
// A DELIVERY RECORDS SIZES AND WRITES NOTHING ELSE (51.206): what they derive pads the host and changes
// which rows stand in it, and an observed element resized while a delivery is under way is a resize
// loop the browser reports. So they are derived in the next frame, ahead of its layout.
//
// THE SECTION JUMPED TO IS NOT ALWAYS THE ONE READ where the jump lands (51.207): its first item can be
// in the middle of a row, or too near the end for its row to reach the top. So a jump is remembered, and
// let go (51.208) by how far the scroller is from where it lands — never by a wheel, a touch or a key,
// which a scrollbar dragged has none of and a scrub along the index has too many of.

import { resized } from './element/resized.ts'
import { keyerOf, type KeyOption } from './itemKey.ts'
import { lastAtOrBefore } from './lastAtOrBefore.ts'
import { type Live, live } from './live.ts'
import { reactive } from './reactive/index.ts'
import { type Disposer, watch } from './reactive/watch.ts'
import {
    type Run,
    runOf,
    scrollAlong,
    scrolledIn,
    scrollEndOf,
    type Scroller,
    scrollerOf,
    scrollPaddingOf,
    startIn,
    viewSizeOf,
} from './scrollerOf.ts'
import { type Sections, sections } from './sections.ts'

// A browser lands a scroll on a whole device pixel, so a row jumped to may stand up to one short.
const LANDED_WITHIN = 1

const startItself = (start: number): number => start

/** What `virtualList` lists, how an item is told apart and grouped, and how much is rendered first. */
export type VirtualListOptions<Item> = {
    /** The items, in order; a function is read live. */
    items: Live<readonly Item[]>
    /** Which way the list runs: down by default, or across at `'x'`, from the side its direction starts at. A function is read live. */
    axis?: Live<'x' | 'y'> | undefined
    /** The section an item stands in — the letter its title starts with, say — for `sections`. */
    section?: ((item: Item) => string) | undefined
    /** Every section `sections` lists, in order, those with no item among them; a function is read live. */
    labels?: Live<readonly string[]> | undefined
    /** Rows rendered past each end of the view. `3` by default; a function is read live. */
    overscan?: Live<number> | undefined
    /** An item's height in pixels, or its width across, its gap left out: an item a row, each as long as this says rather than as measured. Reactive values it reads are followed. */
    size?: ((item: Item) => number) | undefined
    /** Items rendered before the first measurement, and on a server. `40` by default. */
    initial?: number | undefined
    /** An item's height in pixels, or its width across, before one is measured. `48` by default. */
    estimate?: number | undefined
    /** How `scrollTo` and a section's jump scroll. `'auto'` by default; a function is read live. */
    behavior?: Live<'auto' | 'smooth'> | undefined
    /** Whether a pointer dragged along `sections`' host jumps by each jump it reaches. `false` by default; a function is read live. */
    scrub?: Live<boolean> | undefined
} & KeyOption<Item>

/** One item `shown` renders: the item, where it stands in `items`, and its key. */
export type VirtualListEntry<Item> = {
    item: Item
    index: number
    key: string
}

/** One section of the list: its label, and the index of its first item, or `-1` where it has none. */
export type VirtualListSection = {
    label: string
    index: number
}

/** The parts `virtualList` hands back: `<div {...list.host}>`, an `item` per entry of `shown`. */
export type VirtualList<Item> = {
    /** The element the items sit in: what measures them, and carries the rows left out as its padding. */
    readonly host: {
        readonly 'bind:element': (host: Element) => Disposer
        readonly 'data-virtual-list-host': ''
    }
    /** An entry's part: `data-virtual-list-item`, its index, and what measures it. */
    item(entry: VirtualListEntry<Item>): {
        readonly 'data-virtual-list-item': ''
        readonly 'data-index': number
        readonly 'bind:element': (element: Element) => Disposer
    }
    /** The items to render: the rows in view and `overscan` rows past each end. */
    get shown(): readonly VirtualListEntry<Item>[]
    /** The sections `section` groups the items into, and the jumps between them. */
    readonly sections: Sections<
        VirtualListSection,
        { readonly 'data-virtual-list-sections': '' },
        {
            readonly type: 'button'
            readonly disabled: boolean
            readonly 'data-virtual-list-jump': ''
        }
    > & {
        /** Every section, in order. */
        get all(): readonly VirtualListSection[]
    }
    /** Scrolls the item at `index` to the start of the view, past its scroll padding. */
    scrollTo(index: number): void
}

/** A long list's items that are in view, measured from its own markup, as parts to spread. */
export function virtualList<Item>(
    options: VirtualListOptions<Item>,
): VirtualList<Item> {
    // 49.11 — read once: what renders before anything is measured.
    const initial = options.initial ?? 40
    const estimate = options.estimate ?? 48
    const items = () => live(options.items)
    const keyed = keyerOf(options)
    const keyOf = (item: Item) => String(keyed(item))
    const isAcross = () => live(options.axis) === 'x'

    // What the measurements say: items a row holds, a row's height with its gap, the first row in view
    // and how many fit — and whether there is anything measured yet.
    const perRow = reactive(1)
    const rowSize = reactive(estimate)
    const firstRow = reactive(0)
    // 51.64 — the first row past the scroll padding: what a sticky header does not cover. Apart from
    // `firstRow`, since the rows the padding covers still show where what covers them is translucent.
    const currentRow = reactive(0)
    // 51.207 — the item last scrolled to, its index and its key, until it is let go. Its key with it,
    // since an index names another item once `items` changes.
    const jumped = reactive<{ index: number; key: string } | undefined>(
        undefined,
    )
    const fits = reactive(0)
    const measured = reactive(false)
    // 51.210 — where each row starts, and the end after the last, where `size` says how long one is. Kept
    // whole, so a scroll's frame searches it and adds nothing up.
    const gapAlong = reactive(0)
    const starts = reactive((): Float64Array | undefined => {
        const sizeOf = options.size
        if (sizeOf === undefined) return undefined
        const list = items()
        const gap = gapAlong.get()
        const built = new Float64Array(list.length + 1)
        let at = 0
        for (let index = 0; index < list.length; index += 1) {
            at += sizeOf(list[index] as Item) + gap
            built[index + 1] = at
        }
        return built
    })
    // Where a row starts, and the row standing at a distance, from the host's start.
    const startOf = (
        row: number,
        known: Float64Array | undefined,
        size: number,
    ): number =>
        known === undefined
            ? row * size
            : (known[Math.max(0, Math.min(row, known.length - 1))] as number)
    const rowAt = (
        distance: number,
        known: Float64Array | undefined,
        size: number,
    ): number =>
        Math.max(
            0,
            known === undefined
                ? Math.floor(distance / size)
                : lastAtOrBefore(known, startItself, distance),
        )

    const shown = reactive((): readonly VirtualListEntry<Item>[] => {
        const list = items()
        let from = 0
        let to = Math.min(list.length, initial)
        if (measured.get()) {
            const per = perRow.get()
            const rows = Math.ceil(list.length / per)
            const over = live(options.overscan) ?? 3
            const start = Math.min(rows, Math.max(0, firstRow.get() - over))
            const end = Math.min(rows, firstRow.get() + fits.get() + over)
            from = start * per
            to = Math.min(list.length, end * per)
        }
        const entries: VirtualListEntry<Item>[] = []
        for (let index = from; index < to; index += 1) {
            const item = list[index] as Item
            entries.push({ item, index, key: keyOf(item) })
        }
        return entries
    })

    // 51.62 — the rows before `shown` and after it, as the host's block padding.
    const padding = reactive(() => {
        const list = items()
        const entries = shown.get()
        const per = measured.get() ? perRow.get() : 1
        const size = rowSize.get()
        const known = starts.get()
        const rows = Math.ceil(list.length / per)
        const first = entries[0]
        const last = entries.at(-1)
        if (first === undefined || last === undefined)
            return { before: 0, after: 0 }
        return {
            before: startOf(Math.floor(first.index / per), known, size),
            after: Math.max(
                0,
                startOf(rows, known, size) -
                    startOf(Math.ceil((last.index + 1) / per), known, size),
            ),
        }
    })

    let host: Element | undefined
    let scroller: Scroller | undefined
    let run: Run = 'down'
    // `axis` changed since the scroller was found.
    let turned = false
    let hostWidth = 0
    let hostHeight = 0
    let columnGap = 0
    let rowGap = 0
    let frame = 0
    // A size was delivered that nothing has been derived from yet.
    let stale = false
    // What was derived changed, and `hold` has not yet taken it in.
    let remeasured = false
    // The starts the last read was by.
    let readBy: Float64Array | undefined
    // The nearest the scroller has been to where `jumped` lands, since the sizes last changed.
    let nearest = Number.POSITIVE_INFINITY
    // Where the scroller stood as `jumped` was scrolled to, and whether a scroll has ended since it left.
    let jumpedFrom = 0
    let ended = false
    // What each rendered item measured, its inline and its block size.
    const sizes = new Map<Element, { inline: number; block: number }>()

    // 51.59 — a row holds what fits across the host beside the first item measured, gaps counted, and
    // is as tall as the items measured are on average, its gap counted.
    // The last measure taken, kept for a resize of the host that lands while no item is measured.
    let itemAcross = 0
    let itemAlong = 0
    const derive = (): void => {
        if (!stale) return
        stale = false
        const across = isAcross()
        const along = across ? columnGap : rowGap
        // 51.210 — what `size` says is all there is to derive from.
        if (options.size !== undefined) {
            gapAlong.set(along)
            if (perRow.peek() !== 1) perRow.set(1)
            return
        }
        if (sizes.size > 0) {
            let total = 0
            itemAcross = 0
            for (const size of sizes.values()) {
                if (itemAcross === 0)
                    itemAcross = across ? size.block : size.inline
                total += across ? size.inline : size.block
            }
            itemAlong = total / sizes.size
        }
        if (itemAcross === 0) return
        const gap = across ? rowGap : columnGap
        const per = Math.max(
            1,
            Math.floor(
                ((across ? hostHeight : hostWidth) + gap + 0.5) /
                    (itemAcross + gap),
            ),
        )
        const size = itemAlong + along
        const wraps = per !== perRow.peek()
        const grows = Math.abs(size - (rowSize.peek() ?? 0)) > 0.5
        if (wraps) perRow.set(per)
        if (grows) rowSize.set(size)
        if (wraps || grows) remeasured = true
    }

    // 51.58, 51.61 — once a frame: where the view stands over the host, read after the browser's
    // layout rather than in the scroll event that moved it.
    const read = (): void => {
        frame = 0
        if (turned) follow()
        derive()
        if (host === undefined || scroller === undefined) return
        const known = starts.peek()
        if (known === undefined && itemAcross === 0) return
        if (known !== readBy) remeasured = true
        readBy = known
        const start = startIn(host, scroller, run)
        const view = viewSizeOf(scroller, run)
        const size = rowSize.peek() ?? estimate
        const above = -start
        const row = rowAt(above, known, size)
        const fitting = Math.max(
            0,
            known === undefined
                ? Math.ceil((view + Math.min(0, above)) / size) + 1
                : above + view < 0
                  ? 0
                  : rowAt(above + view, known, size) - row + 1,
        )
        const landed = above + scrollPaddingOf(scroller, run) + LANDED_WITHIN
        const reading = rowAt(landed, known, size)
        if (row !== firstRow.peek()) firstRow.set(row)
        if (reading !== currentRow.peek()) currentRow.set(reading)
        if (fitting !== fits.peek()) fits.set(fitting)
        if (!measured.peek()) measured.set(true)
        if (jumped.peek() !== undefined) hold(scroller, start, size, known)
        remeasured = false
    }

    // 51.208 — lets the item jumped to go once the scroller is half a row further from where it lands than
    // it has been, or has stopped short of there.
    const hold = (
        into: Scroller,
        start: number,
        size: number,
        known: Float64Array | undefined,
    ): void => {
        // Sizes just derived move the landing now and the rows at this frame's layout, which can move the
        // scroll with them: neither is the reader's, so the distance is taken afresh a frame on.
        if (remeasured) {
            nearest = Number.POSITIVE_INFINITY
            schedule()
            return
        }
        const row = Math.floor(
            (jumped.peek()?.index ?? 0) / (perRow.peek() ?? 1),
        )
        const scrolled = scrolledIn(into, run)
        const lands = Math.max(
            0,
            Math.min(
                start +
                    scrolled -
                    scrollPaddingOf(into, run) +
                    startOf(row, known, size),
                scrollEndOf(into, run),
            ),
        )
        const distance = Math.abs(scrolled - lands)
        const slack =
            (startOf(row + 1, known, size) - startOf(row, known, size)) / 2
        if (distance > nearest + slack) return letGo()
        nearest = Math.min(nearest, distance)
        // 51.208 — stopped short: by another scroll, or by the reader.
        if (ended && distance > slack) letGo()
        ended = false
    }
    const letGo = (): void => {
        jumped.set(undefined)
        ended = false
    }
    const scrollEnded = (): void => {
        if (scroller === undefined || jumped.peek() === undefined) return
        // Nothing has moved since the jump, so what ended is the scroll before it.
        if (scrolledIn(scroller, run) === jumpedFrom) return
        ended = true
        schedule()
    }
    const schedule = (): void => {
        if (frame === 0 && typeof requestAnimationFrame === 'function')
            frame = requestAnimationFrame(read)
    }
    // 51.206
    const resizedSince = (): void => {
        stale = true
        schedule()
    }

    // 51.61 — found at each delivery and as `axis` turns, never as the host is bound: which ancestor
    // scrolls is told by what it holds.
    let stopScroller: (() => void) | undefined
    const follow = (): void => {
        if (host === undefined) return
        const across = isAcross()
        const found = scrollerOf(host, across)
        run = runOf(found, across)
        if (turned) letGo()
        turned = false
        if (scroller === found) return
        stopScroller?.()
        scroller = found
        found.addEventListener('scroll', schedule, { passive: true })
        found.addEventListener('scrollend', scrollEnded)
        const stopSize =
            found === window
                ? (() => {
                      window.addEventListener('resize', schedule)
                      return () =>
                          window.removeEventListener('resize', schedule)
                  })()
                : resized(found as Element, schedule)
        stopScroller = () => {
            found.removeEventListener('scroll', schedule)
            found.removeEventListener('scrollend', scrollEnded)
            stopSize()
        }
    }

    function scrollTo(index: number): void {
        if (host === undefined || scroller === undefined) return
        // A jump between a delivery and its frame lands by what was delivered.
        if (turned) follow()
        derive()
        const row = Math.floor(index / (perRow.peek() ?? 1))
        const size = rowSize.peek() ?? estimate
        const scrolled = scrolledIn(scroller, run)
        const to =
            startIn(host, scroller, run) +
            scrolled -
            scrollPaddingOf(scroller, run) +
            startOf(row, starts.peek(), size)
        // 51.63 — in `shown` before the scroll lands.
        firstRow.set(row)
        const item = items()[index]
        nearest = Number.POSITIVE_INFINITY
        ended = false
        jumpedFrom = scrolled
        jumped.set(item === undefined ? undefined : { index, key: keyOf(item) })
        scrollAlong(scroller, run, to, live(options.behavior) ?? 'auto')
    }

    const bindHost = (element: Element): Disposer => {
        host = element
        const style = (element as HTMLElement).style
        let padded: boolean | undefined
        // 51.210 — sizes said anew move the rows under the view.
        const stopStarts = watch(() => {
            if (starts.get() !== undefined && scroller !== undefined) schedule()
        })
        const stopPadding = watch(() => {
            const { before, after } = padding.get()
            const across = isAcross()
            // 51.209 — the padding of the axis left goes with it, and the list is measured along the other.
            if (padded !== undefined && padded !== across) {
                if (padded) style.paddingInline = ''
                else style.paddingBlock = ''
                turned = true
                resizedSince()
            }
            padded = across
            if (across) {
                style.paddingInlineStart = `${before}px`
                style.paddingInlineEnd = `${after}px`
            } else {
                style.paddingBlockStart = `${before}px`
                style.paddingBlockEnd = `${after}px`
            }
        })
        const stopHost = resized(element, (entry) => {
            hostWidth = entry.contentRect.width
            hostHeight = entry.contentRect.height
            const measured = getComputedStyle(element)
            columnGap = Number.parseFloat(measured.columnGap) || 0
            rowGap = Number.parseFloat(measured.rowGap) || 0
            follow()
            resizedSince()
        })
        // 51.97 — unbound, it follows nothing.
        return () => {
            stopStarts()
            stopPadding()
            stopHost()
            stopScroller?.()
            stopScroller = undefined
            if (frame !== 0) cancelAnimationFrame(frame)
            frame = 0
            if (host === element) {
                host = undefined
                scroller = undefined
                letGo()
            }
        }
    }

    const sectionList = reactive((): readonly VirtualListSection[] => {
        const of = options.section
        if (of === undefined) return []
        const list = items()
        const found: VirtualListSection[] = []
        const at = new Map<string, number>()
        for (let index = 0; index < list.length; index += 1) {
            const label = of(list[index] as Item)
            if (at.has(label)) continue
            at.set(label, index)
            found.push({ label, index })
        }
        const labels = live(options.labels)
        if (labels === undefined) return found
        const all: VirtualListSection[] = []
        for (const label of labels)
            all.push({ label, index: at.get(label) ?? -1 })
        return all
    })
    // 51.64, 51.207 — the section the first item past the scroll padding stands in, or the one jumped to.
    const current = reactive(() => {
        const listed: VirtualListSection[] = []
        for (const section of sectionList.get())
            if (section.index !== -1) listed.push(section)
        const to = jumped.get()
        const there = to === undefined ? undefined : items()[to.index]
        let first = measured.get() ? currentRow.get() * perRow.get() : 0
        if (to !== undefined && there !== undefined && keyOf(there) === to.key)
            first = to.index
        return listed[lastAtOrBefore(listed, (section) => section.index, first)]
            ?.label
    })

    const index = sections({
        name: 'virtual-list',
        host: { 'data-virtual-list-sections': '' as const },
        current: () => current.get(),
        keyOf: (section: VirtualListSection) => section.label,
        // 51.96
        jump: (section: VirtualListSection) => ({
            type: 'button' as const,
            disabled: section.index === -1,
        }),
        // 51.166
        go: (section) => scrollTo(section.index),
        scrub: () => live(options.scrub),
    })

    return {
        host: { 'bind:element': bindHost, 'data-virtual-list-host': '' },
        item: (entry) => ({
            'data-virtual-list-item': '',
            'data-index': entry.index,
            'bind:element': (element: Element): Disposer => {
                // 51.210 — said rather than measured, so a size that animates is not followed.
                if (options.size !== undefined) return () => {}
                const stop = resized(
                    element,
                    (measuredEntry) => {
                        const box = measuredEntry.borderBoxSize?.[0]
                        sizes.set(element, {
                            inline:
                                box?.inlineSize ??
                                measuredEntry.contentRect.width,
                            block:
                                box?.blockSize ??
                                measuredEntry.contentRect.height,
                        })
                        resizedSince()
                    },
                    'border-box',
                )
                return () => {
                    stop()
                    sizes.delete(element)
                }
            },
        }),
        get shown() {
            return shown.get()
        },
        // Spelled out: a spread of `index` would read `current` once, here.
        sections: {
            host: index.host,
            get all() {
                return sectionList.get()
            },
            get current() {
                return index.current
            },
            jump: index.jump,
        },
        scrollTo,
    }
}

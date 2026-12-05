import { reactive } from '../reactive/index.ts'
import type { Reactive } from '../reactive/Reactive.ts'
import type { Disposer } from '../reactive/watch.ts'
import { Measured } from './Measured.ts'
import { observedTwice } from './observedTwice.ts'
import { resized } from './resized.ts'

type Rect = {
    x: number
    y: number
    top: number
    left: number
    right: number
    bottom: number
    width: number
    height: number
}
/** The part to spread on the element measured: its name, and the binding that measures it. */
type RectPart = {
    /** 49.3 — names the element measured. */
    readonly 'data-element-rect-host': ''
    /** Observes where the element stands as it mounts, and stops as it leaves. */
    readonly 'bind:element': (element: Element) => Disposer
}
type RectObserved = {
    /** The part to spread on the element measured. */
    readonly host: RectPart
    /** The left edge's distance from the viewport's, `undefined` until first read. */
    get x(): number | undefined
    /** The top edge's distance from the viewport's, `undefined` until first read. */
    get y(): number | undefined
    /** The top edge's distance from the viewport's top, `undefined` until first read. */
    get top(): number | undefined
    /** The left edge's distance from the viewport's left, `undefined` until first read. */
    get left(): number | undefined
    /** The right edge's distance from the viewport's left, `undefined` until first read. */
    get right(): number | undefined
    /** The bottom edge's distance from the viewport's top, `undefined` until first read. */
    get bottom(): number | undefined
    /** The element's width, `undefined` until first read. */
    get width(): number | undefined
    /** The element's height, `undefined` until first read. */
    get height(): number | undefined
}

// 32.86 — ONE LISTENER SET FOR EVERY `elementRect` IN THE DOCUMENT, added with the first and removed
// with the last. A scroll is listened for in CAPTURE, where a nested scroller's scroll reaches the
// window though the event does not bubble. 32.81 — a resize of an element itself is seen by the one
// observer every resize in the document shares.
// A Map rather than a WeakMap: the frame walks every bound element, and teardown deletes each one.
const bound = new Map<Element, Placed>()
let frame = 0
// Whether a scroll event arrived since the last frame: such a frame reads and writes but arms
// nothing (32.88), and asks for the frame after it, where the scroll is over unless another came.
let scrolled = false
const SCROLLING: AddEventListenerOptions = { capture: true, passive: true }
const RESIZING: AddEventListenerOptions = { passive: true }
// The frame's reads, kept between frames so a frame allocates no array.
const elements: Element[] = []
const rects: DOMRect[] = []

/**
 * One `elementRect`: what it writes (`Measured`), and the observer watching its element's own box.
 *
 * 32.85 — A MOVE IS SEEN BY OBSERVING THE ELEMENT'S OWN BOX: an `IntersectionObserver` whose root
 * is shrunk by `rootMargin` to the rectangle the last frame read, so the element fills it and any
 * move changes how much of it does. A margin is fixed per observer, so it is one per element, made
 * again only in a frame no scroll preceded whose read moved the element or resized the viewport
 * (32.88). The insets it was made with are kept so that frame can tell.
 */
class Placed extends Measured {
    position: IntersectionObserver | undefined = undefined
    // Stops the shared resize observer telling this element's resizes (32.81).
    unresize: Disposer | undefined = undefined
    top = 0
    right = 0
    bottom = 0
    left = 0
    // The share of the element inside the root it was armed at: 1, or what a clipped element's
    // first delivery reported, so a move is a delivery reporting any other.
    threshold = 1
    // Whether the observer's first delivery, which every observer makes, is still to come.
    first = true
}

/**
 * The part writing an element's rectangle in the viewport into `target`
 * whenever a resize of it, a scroll or a window resize may have moved it.
 *
 * 32.84; 32.83 — its binding's `Disposer` stops observing.
 *
 * 32.87 — NOTHING IS READ HERE: binding schedules the frame every bound element is read in, so a
 * mount of a hundred rows is one batch of reads in one frame rather than a forced layout per row.
 * 32.85 — a move none of the three accompanies (a sibling above growing) is seen by the element's
 * position observer, which the frame arms.
 */
export function elementRect(
    target: Reactive<unknown, Rect, unknown, unknown>,
): RectPart
export function elementRect(target: (rect: Rect) => void): RectPart
/**
 * 32.110 — the rectangle held for the reader: `host` to spread and each of the eight read by name,
 * a value apiece, `undefined` until the first frame reads it (32.87).
 */
export function elementRect(): RectObserved
export function elementRect(target?: unknown): RectPart | RectObserved {
    if (target !== undefined)
        return {
            'data-element-rect-host': '',
            'bind:element': rectBinding(target),
        }
    const x = reactive<number | undefined>(undefined)
    const y = reactive<number | undefined>(undefined)
    const top = reactive<number | undefined>(undefined)
    const left = reactive<number | undefined>(undefined)
    const right = reactive<number | undefined>(undefined)
    const bottom = reactive<number | undefined>(undefined)
    const width = reactive<number | undefined>(undefined)
    const height = reactive<number | undefined>(undefined)
    const write = (measured: Rect): void => {
        x.set(measured.x)
        y.set(measured.y)
        top.set(measured.top)
        left.set(measured.left)
        right.set(measured.right)
        bottom.set(measured.bottom)
        width.set(measured.width)
        height.set(measured.height)
    }
    return {
        host: {
            'data-element-rect-host': '',
            'bind:element': rectBinding(write),
        },
        get x() {
            return x.get()
        },
        get y() {
            return y.get()
        },
        get top() {
            return top.get()
        },
        get left() {
            return left.get()
        },
        get right() {
            return right.get()
        },
        get bottom() {
            return bottom.get()
        },
        get width() {
            return width.get()
        },
        get height() {
            return height.get()
        },
    }
}

// The binding the part carries.
function rectBinding(target: unknown): (element: Element) => Disposer {
    return (element) => {
        if (bound.has(element)) observedTwice('elementRect', element)
        if (bound.size === 0) {
            addEventListener('scroll', scroll, SCROLLING)
            addEventListener('resize', schedule, RESIZING)
        }
        const placed = new Placed(target)
        bound.set(element, placed)
        placed.unresize = resized(element, schedule)
        schedule()
        return () => {
            bound.delete(element)
            placed.unresize?.()
            placed.position?.disconnect()
            if (bound.size > 0) return
            removeEventListener('scroll', scroll, SCROLLING)
            removeEventListener('resize', schedule, RESIZING)
            if (frame !== 0) cancelAnimationFrame(frame)
            frame = 0
            scrolled = false
        }
    }
}

// 32.87 — EVERY TRIGGER BEFORE THE NEXT FRAME IS THAT ONE FRAME: a burst of scroll events reads each
// element once.
function schedule(): void {
    if (frame === 0) frame = requestAnimationFrame(measure)
}

function scroll(): void {
    scrolled = true
    schedule()
}

// 32.87 — EVERY READ BEFORE ANY WRITE: a write wakes readers that may write the DOM, and a read
// after one would force the layout it invalidated, once per element.
// 32.84 — a fresh record per write defeats the identity gate, so a rectangle the target already
// holds is not written: the four it is made of decide the other four.
function measure(): void {
    frame = 0
    // 32.88 — A SCROLL MOVES EVERY ELEMENT AND ITS OWN LISTENER ALREADY SEES THE NEXT STEP, so the
    // observers are left standing until the first frame no scroll event preceded, and made there.
    const scrolling = scrolled
    scrolled = false
    if (scrolling) schedule()
    let count = 0
    for (const element of bound.keys()) {
        elements[count] = element
        rects[count] = element.getBoundingClientRect()
        count += 1
    }
    // The viewport the position observers' margins are taken against, read with the rectangles.
    const viewport = document.documentElement
    const viewportWidth = viewport.clientWidth
    const viewportHeight = viewport.clientHeight
    for (let index = 0; index < count; index += 1) {
        const element = elements[index] as Element
        const rect = rects[index] as DOMRect
        const placed = bound.get(element)
        if (placed === undefined) continue
        if (!scrolling)
            arm(element, placed, rect, viewportWidth, viewportHeight)
        const held = placed.held() as
            | { x?: unknown; y?: unknown; width?: unknown; height?: unknown }
            | null
            | undefined
        if (
            held?.x === rect.x &&
            held.y === rect.y &&
            held.width === rect.width &&
            held.height === rect.height
        )
            continue
        placed.write({
            x: rect.x,
            y: rect.y,
            top: rect.top,
            left: rect.left,
            right: rect.right,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
        })
    }
    elements.length = 0
    rects.length = 0
}

/**
 * 32.88 — makes the element's position observer around `rect`, unless the one standing was made
 * around the same insets. Floored outward, so the root holds the whole element.
 */
function arm(
    element: Element,
    placed: Placed,
    rect: DOMRect,
    viewportWidth: number,
    viewportHeight: number,
): void {
    const top = Math.floor(rect.top)
    const left = Math.floor(rect.left)
    const right = Math.floor(viewportWidth - rect.right)
    const bottom = Math.floor(viewportHeight - rect.bottom)
    if (
        placed.position !== undefined &&
        placed.top === top &&
        placed.left === left &&
        placed.right === right &&
        placed.bottom === bottom
    )
        return
    placed.top = top
    placed.left = left
    placed.right = right
    placed.bottom = bottom
    observePosition(element, placed, 1)
}

function observePosition(
    element: Element,
    placed: Placed,
    threshold: number,
): void {
    placed.position?.disconnect()
    placed.threshold = threshold
    placed.first = true
    placed.position = new IntersectionObserver(deliverPositions, {
        root: document,
        rootMargin: `${-placed.top}px ${-placed.right}px ${-placed.bottom}px ${-placed.left}px`,
        threshold,
    })
    placed.position.observe(element)
}

// 32.85, 32.87 — A DELIVERY READS NOTHING: a move schedules the frame, which reads and arms again. The
// first delivery is the observer saying where it started — the threshold where the element is
// whole in the root, and otherwise the share a clip leaves, which it is armed again at once.
function deliverPositions(
    entries: IntersectionObserverEntry[],
    observer: IntersectionObserver,
): void {
    for (const entry of entries) {
        const element = entry.target
        const placed = bound.get(element)
        if (placed === undefined || placed.position !== observer) continue
        const ratio = entry.intersectionRatio
        const first = placed.first
        placed.first = false
        if (ratio === placed.threshold) continue
        if (!first) schedule()
        else if (ratio > 0 && placed.threshold === 1)
            observePosition(element, placed, ratio)
    }
}

// 51.61, 51.171 — THE ELEMENT AN ELEMENT SCROLLS IN, for the headless components that follow a scroll
// they do not own: `virtualList` from its host, `scrollSpy` from its first section — and where a
// scroll lands within it, which both compute.

/** What scrolls: an element whose overflow does, or the window. */
export type Scroller = Element | Window

/** Which way a list runs: down, or across from the side its scroller's direction starts at. */
export type Run = 'down' | 'right' | 'left'

// An element whose overflow may scroll, as `overflow-y` or `overflow-x` says: `visible` on one computes
// to `auto` beside the other scrolling, so a wrapper scrolling the other way alone reads as one too.
const SCROLLS = new Set(['auto', 'scroll', 'overlay'])

// A wrapper scrolling the other way alone is as long as what it holds, so it is told by having nothing
// to scroll while longer than the window. One no longer is kept: a scroller with too little in it yet to
// scroll reads the same, and what either holds is in view whole. `scrollHeight` rounds, hence the pixel.
const isUnbounded = (element: Element, across: boolean): boolean =>
    across
        ? element.clientWidth > window.innerWidth &&
          element.scrollWidth <= element.clientWidth + 1
        : element.clientHeight > window.innerHeight &&
          element.scrollHeight <= element.clientHeight + 1

/** The element `element` scrolls in, down or across: its nearest ancestor whose overflow does, or the window. */
export function scrollerOf(element: Element, across = false): Scroller {
    for (
        let ancestor = element.parentElement;
        ancestor !== null;
        ancestor = ancestor.parentElement
    ) {
        const style = getComputedStyle(ancestor)
        if (
            SCROLLS.has(across ? style.overflowX : style.overflowY) &&
            !isUnbounded(ancestor, across)
        )
            return ancestor
    }
    return window
}

/** Which way a list `scroller` scrolls runs, down or across. */
export function runOf(scroller: Scroller, across: boolean): Run {
    if (!across) return 'down'
    return getComputedStyle(rootOf(scroller)).direction === 'rtl'
        ? 'left'
        : 'right'
}

/** How far along its run the scroller stands; a browser counts a right-to-left one's scroll below 0. */
export function scrolledIn(scroller: Scroller, run: Run = 'down'): number {
    if (run === 'down')
        return scroller === window
            ? window.scrollY
            : (scroller as Element).scrollTop
    const left =
        scroller === window ? window.scrollX : (scroller as Element).scrollLeft
    // `0 -`, since `-left` at rest is -0.
    return run === 'left' ? 0 - left : left
}

/** Scrolls `scroller` to `to` along its run. */
export function scrollAlong(
    scroller: Scroller,
    run: Run,
    to: number,
    behavior: ScrollBehavior,
): void {
    scroller.scrollTo(
        run === 'down'
            ? { top: to, behavior }
            : { left: run === 'left' ? 0 - to : to, behavior },
    )
}

/** The element whose overflow `scroller` is: the document's root for the window. */
export function rootOf(scroller: Scroller): Element {
    return scroller === window
        ? document.documentElement
        : (scroller as Element)
}

/** What a section's top in the viewport adds up to where `scroller` lands it: its scroll less its scroll padding. */
export function offsetIn(scroller: Scroller): number {
    return (
        scrolledIn(scroller) - viewTopOf(scroller) - scrollPaddingOf(scroller)
    )
}

/** How far along the run `element` starts from where the scroller's view does, below 0 once it is scrolled past. */
export function startIn(
    element: Element,
    scroller: Scroller,
    run: Run,
): number {
    const box = element.getBoundingClientRect()
    if (run === 'down') return box.top - viewTopOf(scroller)
    const view =
        scroller === window
            ? undefined
            : (scroller as Element).getBoundingClientRect()
    return run === 'right'
        ? box.left - (view?.left ?? 0)
        : (view?.right ?? document.documentElement.clientWidth) - box.right
}

/** As far as `scroller` scrolls along its run. */
export function scrollEndOf(scroller: Scroller, run: Run = 'down'): number {
    const root = rootOf(scroller)
    return (
        (run === 'down' ? root.scrollHeight : root.scrollWidth) -
        viewSizeOf(scroller, run)
    )
}

/** How far past the start of its view a scroller lands what it scrolls to. */
export function scrollPaddingOf(scroller: Scroller, run: Run = 'down'): number {
    const style = getComputedStyle(rootOf(scroller))
    const written =
        run === 'down'
            ? style.scrollPaddingTop
            : run === 'right'
              ? style.scrollPaddingLeft
              : style.scrollPaddingRight
    const padding = Number.parseFloat(written) || 0
    // A percentage is computed as written: it is of the scroller's view.
    return written.endsWith('%')
        ? (padding / 100) * viewSizeOf(scroller, run)
        : padding
}

/** Where the scroller's view starts in the viewport: the top of the window, or of the element. */
export function viewTopOf(scroller: Scroller): number {
    return scroller === window
        ? 0
        : (scroller as Element).getBoundingClientRect().top
}

/** How long the scroller's view is along its run: the window's inner size, or the element's client size. */
export function viewSizeOf(scroller: Scroller, run: Run = 'down'): number {
    if (run === 'down')
        return scroller === window
            ? window.innerHeight
            : (scroller as Element).clientHeight
    return scroller === window
        ? window.innerWidth
        : (scroller as Element).clientWidth
}

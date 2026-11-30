// 51.61, 51.171 — THE ELEMENT AN ELEMENT SCROLLS IN, for the headless components that follow a scroll
// they do not own: `virtualList` from its host, `scrollSpy` from its first section — and where a
// scroll lands within it, which both compute.

/** What scrolls: an element whose overflow does, or the window. */
export type Scroller = Element | Window

// An element whose overflow may scroll, as `overflow-y` says: `visible` computes to `auto` beside an
// `overflow-x` that scrolls, so a wrapper scrolling sideways alone reads as one too.
const SCROLLS = new Set(['auto', 'scroll', 'overlay'])

// A wrapper scrolling sideways alone is as tall as what it holds, so it is told by having nothing to
// scroll down while taller than the window. One no taller is kept: a scroller with too little in it yet
// to scroll reads the same, and what either holds is in view whole. `scrollHeight` rounds, hence the pixel.
const isUnbounded = (element: Element): boolean =>
    element.clientHeight > window.innerHeight &&
    element.scrollHeight <= element.clientHeight + 1

/** The element `element` scrolls down in: its nearest ancestor whose overflow does, or the window. */
export function scrollerOf(element: Element): Scroller {
    for (
        let ancestor = element.parentElement;
        ancestor !== null;
        ancestor = ancestor.parentElement
    )
        if (
            SCROLLS.has(getComputedStyle(ancestor).overflowY) &&
            !isUnbounded(ancestor)
        )
            return ancestor
    return window
}

/** Where the scroller stands. */
export function scrolledIn(scroller: Scroller): number {
    return scroller === window
        ? window.scrollY
        : (scroller as Element).scrollTop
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

/** As far as `scroller` scrolls. */
export function scrollEndOf(scroller: Scroller): number {
    return rootOf(scroller).scrollHeight - viewHeightOf(scroller)
}

/** How far below the top of its view a scroller lands what it scrolls to. */
export function scrollPaddingOf(scroller: Scroller): number {
    const written = getComputedStyle(rootOf(scroller)).scrollPaddingTop
    const padding = Number.parseFloat(written) || 0
    // A percentage is computed as written: it is of the scroller's view.
    return written.endsWith('%')
        ? (padding / 100) * viewHeightOf(scroller)
        : padding
}

/** Where the scroller's view starts in the viewport: the top of the window, or of the element. */
export function viewTopOf(scroller: Scroller): number {
    return scroller === window
        ? 0
        : (scroller as Element).getBoundingClientRect().top
}

/** How tall the scroller's view is: the window's inner height, or the element's client height. */
export function viewHeightOf(scroller: Scroller): number {
    return scroller === window
        ? window.innerHeight
        : (scroller as Element).clientHeight
}

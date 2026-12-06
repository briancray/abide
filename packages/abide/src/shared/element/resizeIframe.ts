// 53.113-53.115 — an `<iframe>` as tall as the document it holds.
//
// AN OBSERVER PER FRAME DOCUMENT, made from that document's own window, rather than the shared one
// 32.81 makes: the root it watches lives in another document, and a `ResizeObserver` delivers in the
// rendering steps of the document it was made in.

import { warnOnce } from '../checkParts.ts'
import type { Disposer } from '../reactive/watch.ts'
import { observedTwice } from './observedTwice.ts'

/** One frame `resizeIframe` is bound to, and the root it watches now. */
class Fitted {
    frame: HTMLIFrameElement
    root: Element | undefined = undefined
    observer: ResizeObserver | undefined = undefined
    // The height last written, so an unchanged observation writes nothing.
    height = -1

    constructor(frame: HTMLIFrameElement) {
        this.frame = frame
    }
}

const bound = new WeakMap<Element, Fitted>()
const observedBy = new WeakMap<ResizeObserver, Fitted>()

/** The part setting the height of the `<iframe>` it is spread on to the height of its document. */
export function resizeIframe(): {
    /** 49.3 — names the frame resized. */
    readonly 'data-resize-iframe-host': ''
    /** Watches the frame's document as it mounts, and stops as it leaves. */
    readonly 'bind:element': (element: Element) => Disposer
} {
    return { 'data-resize-iframe-host': '', 'bind:element': fit }
}

// 53.114 — the document is watched from its `load`, and from the binding too: a frame the server
// rendered may have loaded before the page hydrated, and its `load` has gone by.
function fit(element: Element): Disposer {
    if (bound.has(element)) observedTwice('resizeIframe', element)
    const fitted = new Fitted(element as HTMLIFrameElement)
    bound.set(element, fitted)
    element.addEventListener('load', loaded)
    watchRoot(fitted)
    return () => {
        if (bound.get(element) !== fitted) return
        bound.delete(element)
        element.removeEventListener('load', loaded)
        fitted.observer?.disconnect()
        fitted.observer = undefined
        fitted.root = undefined
    }
}

function loaded(event: Event): void {
    const fitted = bound.get(event.currentTarget as Element)
    if (fitted !== undefined) watchRoot(fitted)
}

function watchRoot(fitted: Fitted): void {
    const inside = fitted.frame.contentDocument
    const root = inside?.documentElement ?? undefined
    if (root !== fitted.root) {
        fitted.observer?.disconnect()
        fitted.observer = undefined
        fitted.root = root
    }
    if (inside === null) {
        // 53.115 — a document of another origin cannot be read from this one, so the frame keeps
        // the height it was given. A `srcdoc` frame sandboxed without `allow-same-origin` is one.
        if (process.env.NODE_ENV !== 'production')
            warnOnce(
                'resizeIframe',
                `<iframe> at ${fitted.frame.src || 'srcdoc'} holds a document of another origin, so its height cannot be read. RULEBOOK 53.115`,
            )
        return
    }
    if (root === undefined || fitted.observer !== undefined) return
    const Observer = inside.defaultView?.ResizeObserver ?? ResizeObserver
    const observer = new Observer(rootResized)
    observedBy.set(observer, fitted)
    fitted.observer = observer
    observer.observe(root, { box: 'border-box' })
}

// 53.113 — the border box's block size is its height in a horizontal writing mode and its width in a
// vertical one, so the root's writing mode is read, and the frame's box sizing — after the layout the
// delivery follows, never a forced one (32.82).
function rootResized(
    entries: ResizeObserverEntry[],
    observer: ResizeObserver,
): void {
    const fitted = observedBy.get(observer)
    if (fitted === undefined || fitted.observer !== observer) return
    const entry = entries[entries.length - 1] as ResizeObserverEntry
    const sized = entry.borderBoxSize?.[0]
    let height: number
    if (sized === undefined) height = entry.contentRect.height
    else {
        const view = entry.target.ownerDocument.defaultView
        const writingMode =
            view === null ? '' : view.getComputedStyle(entry.target).writingMode
        height =
            writingMode === '' || writingMode === 'horizontal-tb'
                ? sized.blockSize
                : sized.inlineSize
    }
    // A frame drawn `border-box` — every element is, under a reset such as Tailwind's — counts its
    // own border and padding inside the height written, so they are added for its content to fit.
    const frame = fitted.frame
    const style = getComputedStyle(frame)
    if (style.boxSizing === 'border-box')
        height +=
            Number.parseFloat(style.borderTopWidth) +
            Number.parseFloat(style.borderBottomWidth) +
            Number.parseFloat(style.paddingTop) +
            Number.parseFloat(style.paddingBottom)
    if (height === fitted.height) return
    fitted.height = height
    frame.style.height = `${height}px`
}

// 53.50, 53.58-53.60 — A SCROLLING ELEMENT KEPT AT ITS BOTTOM, as `chat`'s transcript is (53.39), as parts
// an app spreads onto markup of its own: the scroller, and a button taking the reader back down once
// they have scrolled up — which the server writes hidden, since a page arrives following.

import { CONTENT_CHANGES, CONTENT_LOADS } from './CONTENT_CHANGES.ts'
import { resized } from './element/resized.ts'
import { type Live, live } from './live.ts'
import { type Bindable, bindable } from './reactive/bindable.ts'
import { type Reactive, reactive } from './reactive/index.ts'
import { type Disposer, watch } from './reactive/watch.ts'

/** Whether the scroller is following, how near its bottom counts as at it, and how a jump scrolls. */
export type AutoscrollOptions = {
    /** Whether the scroller is kept at its bottom: a `Reactive` to read it and to stop following from the app. Held by the parts, `true`, and handed back as `following`, where none is given. */
    following?: Bindable<boolean> | undefined
    /** Pixels from the bottom that still count as at it. `2` by default; a function is read live. */
    threshold?: Live<number> | undefined
    /** How `toBottom` scrolls. `'smooth'` by default; a function is read live. */
    behavior?: Live<'auto' | 'smooth'> | undefined
}

/** The parts `autoscroll` hands back: `<ol {...follow.host}>` and `<button {...follow.jump}>`. */
export type Autoscroll = {
    /** The scroller's part: what keeps it at its bottom, and `data-following` while it does. */
    readonly host: {
        readonly 'bind:element': (element: Element) => Disposer
        readonly 'data-autoscroll-host': ''
        readonly 'data-following': '' | undefined
    }
    /** The button's part taking the reader back down: `hidden` while following, `data-unseen` once something arrived while scrolled up. */
    readonly jump: {
        readonly type: 'button'
        readonly 'data-autoscroll-jump': ''
        readonly hidden: boolean
        readonly 'data-unseen': '' | undefined
        readonly onclick: () => void
    }
    /** Whether the scroller is following — the `following` handed in, or one of its own. */
    readonly following: Reactive<boolean>
    /** Scrolls the scroller to its bottom, and follows again. */
    toBottom(): void
}

/** A scrolling element kept at its bottom as what it holds grows, until the reader scrolls up. */
export function autoscroll(options: AutoscrollOptions = {}): Autoscroll {
    const following = bindable(options.following) ?? reactive(true)
    const unseen = reactive(false)
    let scroller: Element | undefined
    // Set while a smooth jump is under way: the scrolls it makes on the way down are not the reader's.
    let jumping = false
    // Whether the jump has moved the scroller yet, and the bottom it was made for.
    let moved = false
    let jumpedTo = 0

    // 49.11 — read where it is used.
    const atBottom = (element: Element): boolean =>
        element.scrollHeight - element.scrollTop - element.clientHeight <=
        (live(options.threshold) ?? 2)

    function toBottom(): void {
        unseen.set(false)
        following.set(true)
        if (scroller === undefined) return
        // At the bottom already nothing scrolls, so nothing would say the jump is over.
        jumping = !atBottom(scroller)
        moved = false
        jumpedTo = scroller.scrollHeight - scroller.clientHeight
        scroller.scrollTo({
            top: scroller.scrollHeight,
            behavior: live(options.behavior) ?? 'smooth',
        })
    }

    const bind = (element: Element): Disposer => {
        scroller = element
        const scrolled = (): void => {
            const at = atBottom(element)
            if (jumping) {
                moved = true
                if (at) jumping = false
                return
            }
            if (at !== following.peek()) following.set(at)
            if (at) unseen.set(false)
        }
        const ended = (): void => {
            // Nothing has moved since the jump, so what ended is the scroll before it.
            if (!jumping || !moved) return
            jumping = false
            // It came to the bottom it was made for, and content or a smaller host has moved that since:
            // no reader scrolled. One caught partway ends short of it.
            if (
                following.peek() &&
                jumpedTo - element.scrollTop <= (live(options.threshold) ?? 2)
            )
                element.scrollTop = element.scrollHeight
            else scrolled()
        }
        // One delivery per batch of changes, however many chunks the batch held. AN OBSERVER OF ITS
        // OWN, not one shared as resizes are (32.81): a mutation record names the node that changed,
        // deep in the subtree, so a shared observer would walk each record's ancestors to find which
        // followed element it belongs to — a walk per record of a stream writing one per chunk — where
        // an observer per element is handed only its own, and is told nothing it has to sort.
        // 53.58 — a host its content no longer overflows has nowhere to scroll from, so no scroll
        // will ever come to say it is back at the bottom.
        const grew = (): void => {
            frame = 0
            if (following.peek()) element.scrollTop = element.scrollHeight
            else if (element.scrollHeight > element.clientHeight)
                unseen.set(true)
            else {
                unseen.set(false)
                following.set(true)
            }
        }
        // 53.58 — AND WITH NOTHING CHANGED INSIDE IT: following turned off by the app, or the host
        // grown past what it holds, leaves a host with nowhere to scroll from all the same.
        const fitted = (): void => {
            checking = 0
            if (following.peek() || element.scrollHeight > element.clientHeight)
                return
            unseen.set(false)
            following.set(true)
        }
        // In a frame, as `grew` is: the content the app turned it off for may still be landing.
        let checking = 0
        const stopWatching = watch(() => {
            if (!following.get() && checking === 0)
                checking = requestAnimationFrame(fitted)
        })
        const stopResized = resized(element, fitted)
        // ONE READ A FRAME, however many changes it held: `grew` reads the layout every change since
        // has invalidated, so in the change's own callback it forces one per write — a hover's
        // attribute, a stream's chunk — where the frame lays out once anyway.
        let frame = 0
        const changed = (): void => {
            if (frame === 0) frame = requestAnimationFrame(grew)
        }
        // The parts' own attributes — `data-following`, and the jump's where it stands inside — are
        // the one change that is not content.
        const observer = new MutationObserver((records) => {
            for (const record of records)
                if (
                    record.type !== 'attributes' ||
                    !(
                        (record.target as Element).hasAttribute(
                            'data-autoscroll-host',
                        ) ||
                        (record.target as Element).hasAttribute(
                            'data-autoscroll-jump',
                        )
                    )
                )
                    return changed()
        })
        observer.observe(element, CONTENT_CHANGES)
        element.addEventListener('scroll', scrolled, { passive: true })
        element.addEventListener('scrollend', ended, { passive: true })
        element.addEventListener('load', changed, CONTENT_LOADS)
        return () => {
            observer.disconnect()
            cancelAnimationFrame(frame)
            cancelAnimationFrame(checking)
            stopWatching()
            stopResized()
            element.removeEventListener('scroll', scrolled)
            element.removeEventListener('scrollend', ended)
            element.removeEventListener('load', changed, CONTENT_LOADS)
            if (scroller === element) scroller = undefined
        }
    }

    return {
        host: {
            'bind:element': bind,
            'data-autoscroll-host': '',
            get 'data-following'() {
                return following.get() ? '' : undefined
            },
        },
        jump: {
            type: 'button',
            'data-autoscroll-jump': '',
            get hidden() {
                return following.get()
            },
            get 'data-unseen'() {
                return unseen.get() ? '' : undefined
            },
            onclick: toBottom,
        },
        following,
        toBottom,
    }
}

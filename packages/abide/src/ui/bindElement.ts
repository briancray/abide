import { isReactive } from '#shared/reactive/isReactive.ts'
import { isThenable } from '#shared/reactive/isThenable.ts'
import { type Disposer, reportThrow } from '#shared/reactive/watch.ts'

import { holdWhileLeaving } from './leave.ts'

/**
 * Hands an element to its `bind:element` value; returns the callback's `Disposer`, if any.
 *
 * 32.9 — THE NODE, HANDED OVER. Two forms and one call site: a `Reactive` of an element takes
 * the node as its value, and a callback takes it as its argument and may hand back a `Disposer`
 * — which is what a third-party widget wants, set up where the node arrives and torn down where
 * it goes, rather than in a pair of lifecycle hooks that have to be kept in step. A list holds
 * either form, each handed the node — what an element measured by more than one of `elementSize`, `elementVisible` and `elementRect` is.
 *
 * THE BRAND IS READ FIRST (1.6). A `Reactive` is callable and thenable, so a test for a function
 * answers true for one — and the reference would have been handed to the value instead of being
 * put in it.
 *
 * A `Reactive` IS NOT CLEARED ON TEARDOWN. Nothing decides that it should be: the clause says
 * the value accepts an element, and a page that reads `field.focus()` from a handler after a
 * region swapped is reading a node that left rather than a value that emptied. The callback
 * form is where teardown is decided, and its `Disposer` is the whole of it.
 *
 * 32.38 — A `Disposer` HANDING BACK A THENABLE IS AN EXIT: the element's nodes stay until it settles.
 *
 * 32.68 — THE NODE IS CONNECTED AND WHOLE, and nothing here makes it so: this runs from a region's
 * MOUNT, which every caller (`ArmRegion`, `TryRegion`, `makeRow`) calls after `build`'s nodes are
 * inserted, and last in it, after the blocks and components inside the node (`emitRegion`).
 */
export function bindElement(
    element: Element,
    value: unknown,
): Disposer | undefined {
    if (!Array.isArray(value)) return handOver(element, value)
    // 32.9 — A LIST IS EACH OF ITS CALLBACKS, in order, and its teardown each of their disposers.
    let disposers: Disposer[] | undefined
    for (const one of value) {
        const disposer = handOver(element, one)
        if (disposer !== undefined) (disposers ??= []).push(disposer)
    }
    if (disposers === undefined) return undefined
    const held = disposers
    return () => {
        for (const disposer of held) disposer()
    }
}

function handOver(element: Element, value: unknown): Disposer | undefined {
    if (isReactive(value)) {
        ;(value as unknown as { set(next: unknown): void }).set(element)
        return undefined
    }
    if (typeof value !== 'function') return undefined
    const answered = (value as (node: Element) => unknown)(element)
    if (typeof answered === 'function') return exitOf(element, answered)
    // 1.6 — the brand first: a `Reactive` is thenable, and is not a promised `Disposer`.
    if (!isReactive(answered) && isThenable(answered))
        return promisedDisposer(element, answered)
    return undefined
}

function exitOf(element: Element, disposer: Function): Disposer {
    return () => {
        const leaving = disposer()
        // 1.6 — the brand first: a `Reactive` is thenable, and is not an exit.
        if (!isReactive(leaving) && isThenable(leaving))
            holdWhileLeaving(element, leaving)
    }
}

/**
 * 32.9 — AN ASYNC CALLBACK'S `Disposer` ARRIVES AFTER THE NODE: kept where the node is still bound
 * when it settles, and run as it settles where the node already left — a widget set up after an
 * await is torn down either way. A rejection is 12.6's throw, as a sync callback's surfaces.
 */
function promisedDisposer(
    element: Element,
    answered: PromiseLike<unknown>,
): Disposer {
    let left = false
    let settled: Disposer | undefined
    answered.then(
        (disposer) => {
            if (typeof disposer !== 'function') return
            if (left) disposer()
            else settled = exitOf(element, disposer)
        },
        (thrown) =>
            reportThrow(
                thrown,
                'a bind:element callback rejected. RULEBOOK 32.9.',
            ),
    )
    return () => {
        left = true
        settled?.()
        settled = undefined
    }
}

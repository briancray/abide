// 32.4, 32.95 — AN `on<event>` VALUE IS A LISTENER AND ITS OPTIONS AT ONCE. Handed as the third argument
// too, an `EventListenerObject`'s `capture`, `once`, `passive` and `signal` are what
// `addEventListener` reads them as, and a function carries none of them, so it is added as a function
// alone would be. One call for both shapes, and the same one removes it.
//
// 39.23 — WITH A SCOPE, IT LEAVES WITH IT: a `<window>` or a `<document>` outlives the component that
// listened on it, so the listener is removed when that component's scope stops. An element's is not,
// because the element leaves with the component.

import { isEventName } from '#shared/isEventName.ts'

import type { Scope } from './Scope.ts'

/** Adds an `on<event>` value as `target`'s listener, removed when `scope` stops where one is given. */
export function listen(
    target: EventTarget,
    type: string,
    listener: unknown,
    scope?: Scope,
): void {
    // `onclick={open && show}` — a value that is no listener adds none.
    if (!listener) return
    const added = listener as EventListenerObject
    target.addEventListener(type, added, added as AddEventListenerOptions)
    if (scope !== undefined)
        scope.stops.push(() => unlisten(target, type, added))
}

/** Removes what `listen` added, under the options it was added with (32.4). */
export function unlisten(
    target: EventTarget,
    type: string,
    listener: unknown,
): void {
    const added = listener as EventListenerObject
    target.removeEventListener(type, added, added as EventListenerOptions)
}

/**
 * 39.23 — a part spread on a `<window>` or a `<document>`: each `on<event>` member added as
 * `listen` adds one, removed when `scope` stops. Its other members — the `data-` attribute naming
 * the element it is spread on (49.3) — have no element to land on, and are left.
 */
export function listenParts(
    target: EventTarget,
    part: unknown,
    scope: Scope,
): void {
    if (part === null || typeof part !== 'object') return
    for (const name in part) {
        const lower = name.toLowerCase()
        if (isEventName(lower))
            listen(
                target,
                lower.slice(2),
                (part as Record<string, unknown>)[name],
                scope,
            )
    }
}

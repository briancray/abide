// 32.11 — AN ELEMENT'S SPREAD, KEPT WRITTEN. The server wrote what the value carried at render; a
// watch keeps writing it, removing an attribute the value no longer carries, and an `on<event>`
// listener becomes the element's, with its options (32.4), replaced when the value hands over another.
// 32.113 — on a form control, a `value`, `checked` or `selected` it carries is written into the
// property too, where its attribute moved; whether the element is one is asked once, so a spread on
// anything else pays nothing.

import { BIND_ELEMENT } from '#shared/BIND_ELEMENT.ts'
import { isControl, isControlProperty } from '#shared/isControlProperty.ts'
import { untracked } from '#shared/reactive/tracking.ts'
import type { Disposer } from '#shared/reactive/watch.ts'
import { spreadEntries } from '#shared/spread.ts'

import { bindElement } from './bindElement.ts'
import { listen, unlisten } from './listen.ts'
import type { Scope } from './Scope.ts'
import { writeAttribute, writeControl } from './setAttribute.ts'

/**
 * Keeps an element's spread attributes, `on<event>` listeners and element binding as the value
 * changes; answers the record `bindSpreadElement` hands the binding over through.
 *
 * 32.99 — ONE WATCH FOR THE WHOLE SPREAD, its element binding included. The binding is read on every
 * run, since a value can come to carry one it did not (`{...(open ? tip : {})}`), and a read that has
 * not landed is the watch's to wait on rather than the mount's to throw.
 */
export function bindSpread(
    element: Element,
    read: () => unknown,
    explicit: readonly string[],
    scope: Scope,
): SpreadBinding {
    const binding = new SpreadBinding(element, scope)
    let written = new Set<string>()
    const listeners = new Map<string, EventListener>()
    const tag = element.localName
    const control = isControl(tag)
    scope.watch(() => {
        const value = read()
        const wanted: [string, EventListener][] = []
        const held: string[] = []
        const next = new Set<string>()
        for (const [name, text] of spreadEntries(
            value,
            explicit,
            wanted,
            held,
        )) {
            next.add(name)
            if (writeAttribute(element, name, text) && control)
                controlProperty(element, tag, name, text)
        }
        // 32.117 — a member not landed keeps what it last wrote.
        for (const name of held) if (written.has(name)) next.add(name)
        for (const name of written)
            if (!next.has(name)) {
                element.removeAttribute(name)
                if (control) controlProperty(element, tag, name, null)
            }
        written = next
        const seen = new Set<string>()
        for (const [event, listener] of wanted) {
            seen.add(event)
            const standing = listeners.get(event)
            if (standing === listener) continue
            if (standing !== undefined) unlisten(element, event, standing)
            listen(element, event, listener)
            listeners.set(event, listener)
        }
        for (const [event, listener] of listeners)
            if (!seen.has(event)) {
                unlisten(element, event, listener)
                listeners.delete(event)
            }
        binding.carry(memberOf(value))
    })
    return binding
}

/**
 * 32.99 — A SPREAD'S ELEMENT BINDING, handed the element as `bind:element` hands it: at the region's
 * mount, once the element is connected (32.68), bound again only when the value carries another, and
 * its `Disposer` run when it is replaced or the region is torn down. What lets a headless component
 * carry behavior an attribute cannot — a property to set, a popover to place — inside the one spread.
 *
 * Until the mount, the spread's watch only records what the value carries.
 */
class SpreadBinding {
    element: Element
    scope: Scope
    carried: unknown = undefined
    bound: unknown = undefined
    disposer: Disposer | undefined = undefined
    mounted = false
    owned = false

    constructor(element: Element, scope: Scope) {
        this.element = element
        this.scope = scope
    }

    carry(member: unknown): void {
        this.carried = member
        if (this.mounted) this.bind()
    }

    bind(): void {
        const next = this.carried
        if (next === this.bound) return
        this.disposer?.()
        this.bound = next
        this.disposer =
            next === undefined
                ? undefined
                : untracked(bindElement, this.element, next)
        // A spread that never carries a binding puts nothing on its scope.
        if (this.disposer !== undefined && !this.owned) {
            this.owned = true
            this.scope.stops.push(() => this.disposer?.())
        }
    }
}

/** Hands the spread's element to the binding its value carries, at the region's mount (32.68). */
export function bindSpreadElement(binding: SpreadBinding | undefined): void {
    // A spread whose own unit mismatched made no binding (`warnMismatch`).
    if (binding === undefined) return
    binding.mounted = true
    binding.bind()
}

function controlProperty(
    element: Element,
    tag: string,
    name: string,
    text: string | null,
): void {
    const lower = name.toLowerCase()
    if (isControlProperty(tag, lower)) writeControl(element, lower, text)
}

function memberOf(value: unknown): unknown {
    return value !== null && typeof value === 'object'
        ? (value as Record<string, unknown>)[BIND_ELEMENT]
        : undefined
}

import { afterEach, beforeEach } from 'bun:test'

import { flushSync } from '@abide/abide'

/**
 * A key pressed as a browser presses it — a `keydown` that bubbles and can be cancelled — on `on`, or
 * where focus is when no `on` is given, with what it changed flushed. Returns whether a binding took it.
 * An `on` that is there but null — a missed `querySelector` cast to `Element` — throws rather than
 * pressing whatever has focus.
 */
export function press(
    key: string,
    init: KeyboardEventInit & { on?: Element | Document } = {},
): boolean {
    const { on, ...held } = init
    const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...held,
    })
    const target = 'on' in init ? on : (document.activeElement ?? document.body)
    ;(target as Element | Document).dispatchEvent(event)
    flushSync()
    return event.defaultPrevented
}

/** `press` on one element, found again at each press: `const key = pressOn(field)`. */
export const pressOn =
    (target: () => Element) =>
    (key: string, init: KeyboardEventInit = {}): boolean =>
        press(key, { ...init, on: target() })

/**
 * Text typed as a browser types it — the field's value set and an `input` that bubbles — with what it
 * changed flushed.
 */
export function typeInto(
    field: HTMLInputElement | HTMLTextAreaElement,
    text: string,
): void {
    field.value = text
    field.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
}

/**
 * The animation frames a test asks for, held by id and run when the test says, each handed the time
 * it names — so a test reads what a frame does without waiting on a real one. Installed before each
 * test and put back after it.
 */
export function queuedFrames(): {
    frame: (time: number) => void
    waiting: () => number
} {
    let queued = new Map<number, FrameRequestCallback>()
    let ids = 0
    const native = {
        request: globalThis.requestAnimationFrame,
        cancel: globalThis.cancelAnimationFrame,
    }
    beforeEach(() => {
        queued = new Map()
        globalThis.requestAnimationFrame = (callback) => {
            ids += 1
            queued.set(ids, callback)
            return ids
        }
        globalThis.cancelAnimationFrame = (id) => {
            queued.delete(id)
        }
    })
    afterEach(() => {
        globalThis.requestAnimationFrame = native.request
        globalThis.cancelAnimationFrame = native.cancel
    })
    return {
        frame: (time) => {
            const due = [...queued.values()]
            queued.clear()
            for (const callback of due) callback(time)
            flushSync()
        },
        waiting: () => queued.size,
    }
}

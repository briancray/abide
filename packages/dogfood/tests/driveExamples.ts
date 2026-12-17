import { flushSync } from '@abide/abide'

/**
 * A key pressed as a browser presses it — a `keydown` that bubbles and can be cancelled — on `on`, or
 * where focus is, with what it changed flushed. Returns whether a binding took it.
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
    ;(on ?? document.activeElement ?? document.body).dispatchEvent(event)
    flushSync()
    return event.defaultPrevented
}

/** `press` on one element, found again at each press: `const key = pressOn(field)`. */
export const pressOn =
    (target: () => Element) =>
    (key: string, init: KeyboardEventInit = {}): boolean =>
        press(key, { ...init, on: target() })

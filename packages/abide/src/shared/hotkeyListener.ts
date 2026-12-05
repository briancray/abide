// 53.1-53.9 — KEYBOARD SHORTCUTS AS ONE `keydown` LISTENER, parsed once when it is made: what `hotkeys`
// hands an app inside its part (53.112), and what abide's own behaviors add where they listen. It
// writes no attribute, so a behavior built on it carries no `data-hotkeys-host` (40.57).

import { type HotkeyBinding, hotkeyBinding } from './hotkeyBinding.ts'
import { isApplePlatform } from './isApplePlatform.ts'
import { isEditableTarget } from './isEditableTarget.ts'

/** What a binding runs on its key, alone or with whether it also runs while the visitor types. */
export type Hotkey =
    | ((event: KeyboardEvent) => void)
    | {
          /** Runs on the key, handed the `keydown` that matched. */
          run: (event: KeyboardEvent) => void
          /**
           * Whether the binding runs while the event's target is a field the visitor types in
           * (`isEditableTarget`). `false` by default: a bare `n` belongs to the field it is typed in.
           */
          editable?: boolean | undefined
          /**
           * Whether the binding calls `preventDefault` on the press it runs for. `true` by default;
           * `false` leaves the key's default to the page — an Escape a dialog still closes on.
           */
          prevent?: boolean | undefined
      }

type Bound = HotkeyBinding & {
    run: (event: KeyboardEvent) => void
    editable: boolean
    prevent: boolean
}

/** `hotkeys`' `keydown` listener alone, for a behavior of abide's own that adds it where it listens. */
export function hotkeyListener(
    bindings: Record<string, Hotkey>,
): (event: KeyboardEvent) => void {
    const bound: Bound[] = []
    for (const [written, hotkey] of Object.entries(bindings)) {
        bound.push({
            ...hotkeyBinding(written),
            run: typeof hotkey === 'function' ? hotkey : hotkey.run,
            editable:
                typeof hotkey === 'function' ? false : hotkey.editable === true,
            prevent:
                typeof hotkey === 'function' ? true : hotkey.prevent !== false,
        })
    }
    let apple: boolean | undefined
    return (event) => {
        // 53.8 — a press an inner handler already took, or one an input method is composing.
        if (
            event.defaultPrevented ||
            event.isComposing ||
            event.keyCode === 229
        )
            return
        apple ??= isApplePlatform()
        const editing = isEditableTarget(event.target)
        for (const binding of bound) {
            if (editing && !binding.editable) continue
            if (!matches(binding, event, apple)) continue
            // 53.2.
            if (binding.prevent) event.preventDefault()
            binding.run(event)
            return
        }
    }
}

function matches(
    binding: HotkeyBinding,
    event: KeyboardEvent,
    apple: boolean,
): boolean {
    if (event.ctrlKey !== (binding.ctrl || (binding.mod && !apple)))
        return false
    if (event.metaKey !== (binding.meta || (binding.mod && apple))) return false
    if (event.altKey !== binding.alt) return false
    if (binding.shift !== undefined && event.shiftKey !== binding.shift)
        return false
    // 53.6 — a key named by where it sits is matched there, whatever the layout types.
    if (binding.code !== undefined)
        return event.code.toLowerCase() === binding.code
    const key = event.key.toLowerCase()
    if (key === binding.key) return true
    // 53.6 — a key alt composed into another character (`alt+k` types `˚` on a Mac), or one typed on
    // a layout with no latin letters, is matched by where it sits.
    if (binding.key.length !== 1 || /^[\x20-\x7e]$/.test(event.key))
        return false
    return (
        event.code === `Key${binding.key.toUpperCase()}` ||
        event.code === `Digit${binding.key}`
    )
}

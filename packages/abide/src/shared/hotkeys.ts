// 53.112 — KEYBOARD SHORTCUTS AS A PART an app spreads on `<window>` or an element of its own: the
// element's name, and the listener `hotkeyListener` makes. Nothing runs at import, so an app that
// never names `hotkeys` ships none of it.

import { type Hotkey, hotkeyListener } from './hotkeyListener.ts'

/**
 * 53.112 — keyboard shortcuts as a part: spread it on `<window>` for the whole page, or on an element
 * for the keys pressed inside it. Its `onkeydown` runs the binding a key press matches.
 *
 * A binding is its modifiers and then its key, joined by `+`: `'n'`, `'?'`, `'shift+n'`,
 * `'mod+k'`, `'Escape'`, `'alt+ArrowUp'`. The key is `KeyboardEvent.key`, matched case-blind, and
 * `space` names `' '`; a key written as its `KeyboardEvent.code` — `'KeyQ'`, `'Digit1'`,
 * `'mod+Slash'` — is matched by where it sits, whatever the layout types there. The modifiers are `ctrl`, `meta`, `alt`, `shift`, and `mod`, which is ⌘ on an
 * Apple platform and Ctrl on any other. `keyLabel` writes a binding for a person to read.
 *
 * @param bindings each binding, to what it runs; the first that matches a press is the one that runs
 */
export function hotkeys(bindings: Record<string, Hotkey>): {
    /** 49.3 — names the element the part is spread on; on `<window>` there is none, and it lands nowhere. */
    readonly 'data-hotkeys-host': ''
    /** Runs the binding a key press matches, the first in the order written. */
    readonly onkeydown: (event: KeyboardEvent) => void
} {
    return { 'data-hotkeys-host': '', onkeydown: hotkeyListener(bindings) }
}

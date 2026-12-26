import { hotkeyBinding } from '#shared/hotkeyBinding.ts'

import { EVENT_MODIFIER } from './EVENT_MODIFIER.ts'

const NAMED_KEYS: Record<string, string> = {
    enter: '\r',
    return: '\r',
    tab: '\t',
    escape: '\x1b',
    backspace: '\b',
    delete: '\x7f',
    // 38.207 — spelled as `hotkeys` matches them in a page and `keyLabel` writes them.
    arrowup: '\uf700',
    arrowdown: '\uf701',
    arrowleft: '\uf702',
    arrowright: '\uf703',
}

/** The number of the function key `key` names, `f1` to `f12`, or `undefined` where it names none. */
export function functionKeyOf(key: string): number | undefined {
    const numbered = /^f([1-9]|1[0-2])$/.exec(key)
    return numbered === null ? undefined : Number(numbered[1])
}

/**
 * A `MenuItem`'s `key` as AppKit spells a shortcut: the key, and the mask of the modifiers written
 * before it. 53.9 — read by `hotkeyBinding`, as `hotkeys` and `keyLabel` read it, and a menu bar is
 * AppKit's alone, so `mod` is ⌘ here.
 */
export function menuShortcut(key: string | undefined): {
    keyEquivalent: string
    modifiers: number
} {
    if (key === undefined || key === '')
        return { keyEquivalent: '', modifiers: 0 }
    const binding = hotkeyBinding(key)
    const modifiers =
        (binding.shift === true ? EVENT_MODIFIER.SHIFT : 0) |
        (binding.ctrl ? EVENT_MODIFIER.CONTROL : 0) |
        (binding.alt ? EVENT_MODIFIER.OPTION : 0) |
        (binding.meta || binding.mod ? EVENT_MODIFIER.COMMAND : 0)
    const functionKey = functionKeyOf(binding.key)
    const keyEquivalent =
        NAMED_KEYS[binding.key] ??
        (functionKey === undefined
            ? binding.key
            : String.fromCharCode(0xf704 + functionKey - 1))
    return { keyEquivalent, modifiers }
}

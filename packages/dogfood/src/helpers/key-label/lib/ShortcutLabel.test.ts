import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import ShortcutLabel from './ShortcutLabel.abide'

function press(init: KeyboardEventInit): boolean {
    const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
        ...init,
    })
    document.querySelector('input')?.dispatchEvent(event)
    flushSync()
    return event.defaultPrevented
}

// 53.3, 53.11 — OFF AN APPLE PLATFORM `mod` IS CTRL, in the label and in the key it runs on: the label
// reads Ctrl+Enter, ⌘↩ runs nothing, and Ctrl+Enter counts. THE REVERT: match `mod` as ⌘ everywhere
// — the label reads ⌘↩, and the Ctrl press is not taken.
test('anywhere else the label and the key are Ctrl+Enter', async () => {
    Object.defineProperty(navigator, 'userAgent', {
        configurable: true,
        get: () =>
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    })
    using _agent = {
        [Symbol.dispose]: () => Reflect.deleteProperty(navigator, 'userAgent'),
    }
    using _shortcut = await mount(ShortcutLabel({}))
    expect(document.querySelector('kbd')?.textContent).toBe('Ctrl+Enter')
    expect(press({ metaKey: true })).toBe(false)
    expect(document.querySelector('p:last-child')?.textContent).toBe('Count: 0')
    expect(press({ ctrlKey: true })).toBe(true)
    expect(document.querySelector('p:last-child')?.textContent).toBe('Count: 1')
})

import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount } from '@abide/harness/abide'
import { atMost } from '@abide/harness/gate'

import PageKey from './PageKey.abide'

// A key pressed where focus is, and whether a binding took it.
function press(key: string, init: KeyboardEventInit = {}): boolean {
    const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...init,
    })
    ;(document.activeElement ?? document.body).dispatchEvent(event)
    flushSync()
    return event.defaultPrevented
}
const count = () => document.querySelector('p')?.textContent

// 53.2, 53.7, 53.8 — A KEY ON THE PAGE IS TAKEN, A KEY TYPED IN A FIELD IS A LETTER: the binding runs
// and is prevented where focus is on the page, and neither in a field nor while an input method composes.
// THE REVERT: drop 53.7's editable-target check, and the n typed in the field is taken (true where
// false is) and Count reads 2.
test('n pressed on the page runs, and an n typed in a field stays there — 53.2, 53.7, 53.8', async () => {
    using _keys = await mount(PageKey({}))
    expect(press('n')).toBe(true)
    expect(count()).toBe('Count: 1')
    // A field elsewhere on the page: typed in it, n is a letter, and nothing is built.
    const field = document.body.appendChild(document.createElement('input'))
    field.focus()
    let taken = true
    const work = measure(() => {
        taken = press('n')
    })
    expect(taken).toBe(false)
    atMost(work, { nodesCreated: 0, attributesSet: 0 })
    expect(count()).toBe('Count: 1')
    field.remove()
    // An input method composing is not a shortcut either.
    expect(press('n', { isComposing: true })).toBe(false)
    expect(count()).toBe('Count: 1')
})

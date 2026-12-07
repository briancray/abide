import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount, settled } from '@abide/harness/abide'

import PickAFruit from './PickAFruit.abide'

const input = () => document.querySelector('input') as HTMLInputElement
const names = () =>
    [...document.querySelectorAll('[role=option]')].map(
        (option) => option.textContent,
    )
const shut = () => document.querySelector('[role=listbox]') === null
const active = () =>
    document.querySelector('[role=option][data-active]')?.textContent

function key(name: string, alt = false) {
    input().dispatchEvent(
        new KeyboardEvent('keydown', {
            key: name,
            altKey: alt,
            cancelable: true,
        }),
    )
    flushSync()
}

// 51.92 — A PRESS ASKS FOR THE LIST, FOCUS DOES NOT: Tab reaching the field opens nothing, a click
// lists every option, and a second click shuts it, as a press on a menu's trigger does. THE REVERT:
// drop `onclick` from the input part — a click lists nothing; open on `focus` too — Tab opens it.
test('a press lists every option and a second shuts it, and focus opens nothing — 51.92', async () => {
    using _picker = await mount(PickAFruit({}))
    input().dispatchEvent(new FocusEvent('focus'))
    input().dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    flushSync()
    expect(shut()).toBe(true)
    input().click()
    flushSync()
    await settled()
    expect(names()).toEqual(['Apple', 'Banana', 'Cherry'])
    input().click()
    flushSync()
    expect(shut()).toBe(true)
})

// 51.93 — ALT WITH AN ARROW OPENS OR SHUTS, AND NEVER STEPS: Alt+ArrowDown opens the list, again on
// the open list it leaves the active option where it stands, and Alt+ArrowUp shuts it. THE REVERT:
// hand Alt+arrows to the list as plain arrows — the second Alt+ArrowDown steps to Banana, and
// Alt+ArrowUp steps rather than shutting.
test('Alt+ArrowDown opens the list without stepping, and Alt+ArrowUp shuts it — 51.93', async () => {
    using _picker = await mount(PickAFruit({}))
    key('ArrowDown', true)
    await settled()
    expect(shut()).toBe(false)
    expect(active()).toBe('Apple')
    key('ArrowDown', true)
    expect(active()).toBe('Apple')
    key('ArrowUp', true)
    expect(shut()).toBe(true)
    key('ArrowUp', true)
    expect(shut()).toBe(true)
})

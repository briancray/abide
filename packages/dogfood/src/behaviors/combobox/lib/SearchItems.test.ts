import { afterEach, expect, jest, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount, settled } from '@abide/harness/abide'

import SearchItems from './SearchItems.abide'

// The example holds a search back 200 ms after the last keystroke (51.18).
const DEBOUNCE_MILLISECONDS = 200

const input = () => document.querySelector('input') as HTMLInputElement
const options = () =>
    [...document.querySelectorAll('[role=option]')].map((option) => ({
        name: option.textContent,
        active: option.hasAttribute('data-active'),
    }))
const open = () => document.querySelector('[data-open]') !== null

function typeNow(text: string) {
    input().value = text
    input().dispatchEvent(new Event('input'))
    flushSync()
}

// The debounce runs on a fake clock, set before the mount so every one of its timers is on it; the
// search it lets out answers on the real one.
async function stopTyping() {
    jest.advanceTimersByTime(DEBOUNCE_MILLISECONDS)
    jest.useRealTimers()
    await settled()
    jest.useFakeTimers()
}

async function type(text: string) {
    typeNow(text)
    await stopTyping()
}

afterEach(() => jest.useRealTimers())

function press(key: string) {
    input().dispatchEvent(
        new KeyboardEvent('keydown', { key, cancelable: true }),
    )
    flushSync()
}

// THE REVERT: drop `data-active` from the option part — every option reads `active: false`, and Enter
// still picks the first, so only the attribute tells the reader which.
test('typing searches, and Enter picks the active option — 51.15, 51.22, 51.24, 51.25, 51.26, 51.32', async () => {
    jest.useFakeTimers()
    using _picker = await mount(SearchItems({}))
    expect(document.querySelector('[role=listbox]')).toBeNull()
    await type('e')
    expect(options()).toEqual([
        { name: 'Apple', active: true },
        { name: 'Cherry', active: false },
    ])
    press('ArrowDown')
    expect(
        document.getElementById(input().getAttribute('aria-activedescendant')!)
            ?.textContent,
    ).toBe('Cherry')
    press('Enter')
    expect([input().value, open()]).toEqual(['Cherry', false])
})

// 51.19, 51.31 — WHILE A SEARCH IS PENDING the options last found stay listed and the root carries
// `data-busy`; a click on an option picks it (51.23). THE REVERT: list nothing while the search runs —
// the two fruits `a` found are gone before `zz` has answered.
test('a search in flight keeps the last options listed — 51.19, 51.23, 51.31', async () => {
    jest.useFakeTimers()
    using _picker = await mount(SearchItems({}))
    await type('a')
    expect(options()).toHaveLength(2)
    typeNow('zz')
    expect([
        options().length,
        document.querySelector('[data-busy]') !== null,
    ]).toEqual([2, true])
    await stopTyping()
    expect(options()).toEqual([])
    await type('ban')
    ;(document.querySelector('[role=option]') as HTMLElement).click()
    flushSync()
    expect([input().value, open()]).toEqual(['Banana', false])
})

// 51.92 — A SEARCH OPENS ON A PRESS ONLY ONCE THERE IS TEXT TO SEARCH FOR: nothing has been searched
// for an empty field. THE REVERT: open on a press whatever the field holds — an empty list opens.
test('a press on an empty search field opens nothing, and with text lists what it finds — 51.92', async () => {
    jest.useFakeTimers()
    using _picker = await mount(SearchItems({}))
    input().click()
    flushSync()
    expect(open()).toBe(false)
    await type('ch')
    // Alt+ArrowUp shuts the list and keeps the text, where Escape would drop it (51.27, 51.93).
    input().dispatchEvent(
        new KeyboardEvent('keydown', {
            key: 'ArrowUp',
            altKey: true,
            cancelable: true,
        }),
    )
    flushSync()
    expect(open()).toBe(false)
    input().click()
    await settled()
    expect(options().map((option) => option.name)).toEqual(['Cherry'])
})

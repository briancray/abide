import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import OwnChips from './OwnChips.abide'

const input = () => document.querySelector('input') as HTMLInputElement
const chips = () =>
    [...document.querySelectorAll('[data-combobox-chip]')].map((chip) =>
        chip.firstChild?.textContent?.trim(),
    )

function type(text: string) {
    input().value = text
    input().dispatchEvent(new Event('input'))
    flushSync()
}

function pick(name: string) {
    const option = [
        ...document.querySelectorAll<HTMLElement>('[role=option]'),
    ].find((each) => each.textContent === name)!
    option.click()
    flushSync()
    return option
}

// THE REVERT: read `value` as one item, and the second pick replaces the first.
test('picking adds an option, picking it again takes it out, and the list stays open — 51.33', async () => {
    using _picker = await mount(OwnChips({}))
    type('a')
    const apple = pick('Apple')
    expect(chips()).toEqual(['Apple'])
    // The list stays open, the typed text is cleared, and the pick is marked.
    expect(document.querySelector('[role=listbox]')).not.toBeNull()
    expect(input().value).toBe('')
    expect(apple.hasAttribute('data-selected')).toBe(true)
    pick('Banana')
    expect(chips()).toEqual(['Apple', 'Banana'])
    pick('Apple')
    expect(chips()).toEqual(['Banana'])
})

// THE REVERT: drop the Backspace arm from `combobox`'s `keydown` — all three picks stay.
test('Backspace in an empty input takes out the last pick, and a chip takes out its own', async () => {
    using _picker = await mount(OwnChips({}))
    input().click()
    flushSync()
    pick('Apple')
    pick('Banana')
    pick('Cherry')
    input().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Backspace', cancelable: true }),
    )
    flushSync()
    expect(chips()).toEqual(['Apple', 'Banana'])
    ;(
        document.querySelector(
            '[aria-label="Remove Apple"]',
        ) as HTMLButtonElement
    ).click()
    flushSync()
    expect(chips()).toEqual(['Banana'])
})

import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import CapPicks from './CapPicks.abide'

const input = () => document.querySelector('input') as HTMLInputElement
const chips = () =>
    [...document.querySelectorAll('[data-combobox-chip]')].map((chip) =>
        chip.firstChild?.textContent?.trim(),
    )
const options = () =>
    [...document.querySelectorAll('[role=option]')].map((option) =>
        option.textContent?.trim(),
    )

function type(text: string) {
    input().value = text
    input().dispatchEvent(new Event('input'))
    flushSync()
}

function enter() {
    input().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }),
    )
    flushSync()
}

// THE REVERT: clear the typed text before `value.set` rather than after it settles, and the
// refused "Cherry" is wiped from the field.
test('a pick the schema refuses leaves the picks, the field and the list as they stood', async () => {
    using _picker = await mount(CapPicks({}))
    type('Banana')
    enter()
    expect(chips()).toEqual(['Apple', 'Banana'])
    type('Cherry')
    enter()
    expect(chips()).toEqual(['Apple', 'Banana'])
    expect(input().value).toBe('Cherry')
    expect(options()).toEqual(['Cherry'])
})

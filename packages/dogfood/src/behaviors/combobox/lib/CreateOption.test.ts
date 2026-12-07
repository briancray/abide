import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import CreateOption from './CreateOption.abide'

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

// 51.190 — THE REVERT: drop `create`, and Enter on "Date" picks nothing.
test('an option nobody has written yet is listed last, and Enter adds it — 51.190', async () => {
    using _picker = await mount(CreateOption({}))
    type('ch')
    expect(options()).toEqual(['Cherry', 'Add “ch”'])
    type('Date')
    expect(options()).toEqual(['Add “Date”'])
    input().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }),
    )
    flushSync()
    expect(chips()).toEqual(['Date'])
    expect(input().value).toBe('')
    // An option the picker holds already is never offered again.
    type('DATE')
    expect(options()).toEqual([])
})

import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import { press, typeInto } from '../../../../tests/driveExamples.ts'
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

// 51.190 — THE REVERT: drop `create`, and Enter on "Date" picks nothing.
test('an option nobody has written yet is listed last, and Enter adds it — 51.190', async () => {
    using _picker = await mount(CreateOption({}))
    typeInto(input(), 'ch')
    expect(options()).toEqual(['Cherry', 'Add “ch”'])
    typeInto(input(), 'Date')
    expect(options()).toEqual(['Add “Date”'])
    press('Enter', { on: input() })
    expect(chips()).toEqual(['Date'])
    expect(input().value).toBe('')
    // An option the picker holds already is never offered again.
    typeInto(input(), 'DATE')
    expect(options()).toEqual([])
})

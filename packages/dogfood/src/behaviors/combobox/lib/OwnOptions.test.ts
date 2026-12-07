import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import OwnOptions from './OwnOptions.abide'

const input = () => document.querySelector('input') as HTMLInputElement
const names = () =>
    [...document.querySelectorAll('[role=option]')].map(
        (option) => option.textContent,
    )
const value = () => document.querySelector('p')?.textContent

function type(text: string) {
    input().value = text
    input().dispatchEvent(new Event('input'))
    flushSync()
}

function escape() {
    const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        cancelable: true,
        bubbles: true,
    })
    input().dispatchEvent(event)
    flushSync()
    return event.defaultPrevented
}

// 51.16 — the list narrows to the fruits whose `label` holds what was typed, whatever its case.
// THE REVERT: match the text as typed — `AN` lists nothing.
test('typing narrows the options, ignoring case — 51.16', async () => {
    using _picker = await mount(OwnOptions({}))
    type('AN')
    expect(names()).toEqual(['Banana'])
    type('')
    expect(names()).toHaveLength(3)
})

// 51.27, 51.28 — THE FIRST ESCAPE SHUTS THE LIST AND DROPS WHAT WAS TYPED, so the field shows the
// option picked again; the second clears the pick; the third is the page's. THE REVERTS: leave the
// typed text standing on the first, and the field reads `che` beside Value: cherry; hand every
// Escape to the list, and the third is prevented, so a `<dialog>` holding the picker never cancels.
test('Escape shuts, then clears, then is left to the page — 51.27, 51.28', async () => {
    using _picker = await mount(OwnOptions({}))
    type('ch')
    input().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }),
    )
    flushSync()
    expect([input().value, value()]).toEqual(['Cherry', 'Value: cherry'])
    type('che')
    expect(escape()).toBe(true)
    expect(document.querySelector('[role=listbox]')).toBeNull()
    expect(input().value).toBe('Cherry')
    expect(escape()).toBe(true)
    expect([input().value, value()]).toEqual(['', 'Value: none'])
    expect(escape()).toBe(false)
})

// 51.29 — LEAVING THE FIELD SHUTS THE LIST AND DROPS WHAT WAS TYPED: what it shows is what it holds.
// THE REVERT: shut the list on blur and keep the text — the field reads `ba` with nothing picked.
test('leaving the field shuts the list, and it shows the pick again — 51.29', async () => {
    using _picker = await mount(OwnOptions({}))
    type('ba')
    input().dispatchEvent(new FocusEvent('blur'))
    flushSync()
    expect([
        document.querySelector('[role=listbox]'),
        input().value,
        value(),
    ]).toEqual([null, '', 'Value: none'])
})

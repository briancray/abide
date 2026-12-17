import { expect, test } from 'bun:test'

import { mount, settled } from '@abide/harness/abide'

import { press } from '../../../../tests/driveExamples.ts'
import RefuseAnEmptySave from './RefuseAnEmptySave.abide'

const view = () =>
    document.querySelector('[data-inline-edit-view]') as HTMLButtonElement
const input = () =>
    document.querySelector('[data-inline-edit-input]') as HTMLInputElement
const error = () => document.querySelector('p')?.textContent
const enter = async (text: string) => {
    input().value = text
    press('Enter', { on: input() })
    await settled()
}

// 56.24-56.26, 56.28 — A REFUSED SAVE KEEPS THE EDIT OPEN, AN ACCEPTED ONE WRITES AND HANDS FOCUS BACK.
// THE REVERT: write `value` before `save` settles, and the refused edit closes with the button
// reading blank where Item 1 is.
test('a value is edited where it stands, and a refused save stays open — 56.24, 56.25, 56.26, 56.28', async () => {
    using _edit = await mount(RefuseAnEmptySave({}))
    expect(input().hidden).toBe(true)
    view().click()
    await settled()
    expect([input().hidden, input().value, document.activeElement]).toEqual([
        false,
        'Item 1',
        input(),
    ])
    await enter('  ')
    expect(error()).toBe('Error: Empty')
    expect(input().hidden).toBe(false)
    expect(view().textContent).toBe('Item 1')
    await enter('Item 2')
    expect(view().textContent).toBe('Item 2')
    expect([input().hidden, document.activeElement]).toEqual([true, view()])
})

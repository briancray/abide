import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import { typeInto } from '../../../../tests/driveExamples.ts'
import UndoAnEdit from './UndoAnEdit.abide'

// 56.18, 56.22 — RESET PUTS THE FORM BACK AS IT OPENED, and is disabled while there is nothing to undo.
// THE REVERT: drop `onreset` from the form's part — the button stays enabled after the reset.
test('reset puts the form back as it opened', async () => {
    using _form = await mount(UndoAnEdit({}))
    const name = document.querySelector('input[name=name]') as HTMLInputElement
    const reset = document.querySelector('button') as HTMLButtonElement
    expect(reset.disabled).toBe(true)
    typeInto(name, 'Item 2')
    expect(reset.disabled).toBe(false)
    reset.click()
    flushSync()
    expect(name.value).toBe('Item 1')
    expect(reset.disabled).toBe(true)
})

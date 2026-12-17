import { expect, test } from 'bun:test'

import { mount, settled } from '@abide/harness/abide'

import { typeInto } from '../../../../tests/driveExamples.ts'
import SavedIsTheNewStart from './SavedIsTheNewStart.abide'

// 56.19 — WHAT WAS SAVED IS WHAT THE FORM IS READ AGAINST NEXT: after a save, the name saved reads
// unchanged and the one it opened with reads changed. THE REVERT: drop the watch over the call — the
// form reads dirty after the save.
test('a save makes what was saved what an edit is read against', async () => {
    using _form = await mount(SavedIsTheNewStart({}))
    const name = document.querySelector('input[name=name]') as HTMLInputElement
    const dirty = () => document.querySelector('p')?.textContent
    typeInto(name, 'Item 2')
    expect(dirty()).toBe('Dirty: yes')
    ;(document.querySelector('form') as HTMLFormElement).requestSubmit()
    await settled()
    expect(dirty()).toBe('Dirty: no')
    typeInto(name, 'Item 1')
    expect(dirty()).toBe('Dirty: yes')
    typeInto(name, 'Item 2')
    expect(dirty()).toBe('Dirty: no')
})

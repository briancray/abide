import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import { typeInto } from '../../../../tests/driveExamples.ts'
import KnowItWasEdited from './KnowItWasEdited.abide'
import MarkWhatChanged from './MarkWhatChanged.abide'

const name = () =>
    document.querySelector('input[name=name]') as HTMLInputElement

// 56.14, 56.16, 56.21 — AN EDIT READS CHANGED AGAINST THE FORM AS IT OPENED: the name typed carries
// `data-changed` until it reads as it opened again, and the form reads dirty for as long. THE REVERT:
// compare each field against blank — the name the form filled in reads changed before anything is typed.
test('an edit marks the field it changed and the form dirty', async () => {
    {
        using _form = await mount(MarkWhatChanged({}))
        expect(name().hasAttribute('data-changed')).toBe(false)
        typeInto(name(), 'Item 2')
        expect(name().hasAttribute('data-changed')).toBe(true)
        typeInto(name(), 'Item 1')
        expect(name().hasAttribute('data-changed')).toBe(false)
    }
    {
        using _form = await mount(KnowItWasEdited({}))
        const dirty = () => document.querySelector('p')?.textContent
        expect(dirty()).toBe('Dirty: no')
        typeInto(name(), 'Item 2')
        expect(dirty()).toBe('Dirty: yes')
    }
})

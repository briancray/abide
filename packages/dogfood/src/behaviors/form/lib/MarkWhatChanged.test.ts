import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import KnowItWasEdited from './KnowItWasEdited.abide'
import MarkWhatChanged from './MarkWhatChanged.abide'

const name = () =>
    document.querySelector('input[name=name]') as HTMLInputElement
const typed = (value: string) => {
    name().value = value
    name().dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
}

// 56.14, 56.16, 56.21 — AN EDIT READS CHANGED AGAINST THE FORM AS IT OPENED: the name typed carries
// `data-changed` until it reads as it opened again, and the form reads dirty for as long. THE REVERT:
// compare each field against blank — the name the form filled in reads changed before anything is typed.
test('an edit marks the field it changed and the form dirty', async () => {
    {
        using _form = await mount(MarkWhatChanged({}))
        expect(name().hasAttribute('data-changed')).toBe(false)
        typed('Item 2')
        expect(name().hasAttribute('data-changed')).toBe(true)
        typed('Item 1')
        expect(name().hasAttribute('data-changed')).toBe(false)
    }
    {
        using _form = await mount(KnowItWasEdited({}))
        const dirty = () => document.querySelector('p')?.textContent
        expect(dirty()).toBe('Dirty: no')
        typed('Item 2')
        expect(dirty()).toBe('Dirty: yes')
    }
})

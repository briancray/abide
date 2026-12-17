import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import { typeInto } from '../../../../tests/driveExamples.ts'
import MarkMatch from './MarkMatch.abide'

// THE REVERT: drop `{...run.match}` from the `<mark>` and the attribute check reports false.
test('what is typed is marked in each item that holds it', async () => {
    using _find = await mount(MarkMatch({}))
    const field = document.querySelector('input') as HTMLInputElement
    typeInto(field, 'item')
    const marks = [...document.querySelectorAll('mark')].map(
        (mark) => mark.textContent,
    )
    expect(marks).toEqual(['Item', 'Item'])
    expect(
        document.querySelector('mark')?.hasAttribute('data-highlight-match'),
    ).toBe(true)
})

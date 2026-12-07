import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import MarkMatch from './MarkMatch.abide'

// THE REVERT: drop `{...run.match}` from the `<mark>` and the attribute check reports false.
test('what is typed is marked in each item that holds it', async () => {
    using _find = await mount(MarkMatch({}))
    const field = document.querySelector('input') as HTMLInputElement
    field.value = 'item'
    field.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    const marks = [...document.querySelectorAll('mark')].map(
        (mark) => mark.textContent,
    )
    expect(marks).toEqual(['Item', 'Item'])
    expect(
        document.querySelector('mark')?.hasAttribute('data-highlight-match'),
    ).toBe(true)
})

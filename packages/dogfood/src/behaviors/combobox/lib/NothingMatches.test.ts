import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import NothingMatches from './NothingMatches.abide'

const input = () => document.querySelector('input') as HTMLInputElement
const empty = () =>
    document.querySelector('[data-combobox-empty]')?.textContent?.trim()

function type(text: string) {
    input().value = text
    input().dispatchEvent(new Event('input'))
    flushSync()
}

// THE REVERT: read `nothingFound` as true whenever the list is open — Nothing matches stands under
// Banana too.
test('text no option holds lists none and says so', async () => {
    using _picker = await mount(NothingMatches({}))
    type('an')
    expect(empty()).toBeUndefined()
    type('zz')
    expect([
        document.querySelectorAll('[role=option]').length,
        empty(),
    ]).toEqual([0, 'Nothing matches'])
})

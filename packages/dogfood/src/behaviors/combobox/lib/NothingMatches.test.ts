import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import { typeInto } from '../../../../tests/driveExamples.ts'
import NothingMatches from './NothingMatches.abide'

const input = () => document.querySelector('input') as HTMLInputElement
const empty = () =>
    document.querySelector('[data-combobox-empty]')?.textContent?.trim()

// THE REVERT: read `nothingFound` as true whenever the list is open — Nothing matches stands under
// Banana too.
test('text no option holds lists none and says so', async () => {
    using _picker = await mount(NothingMatches({}))
    typeInto(input(), 'an')
    expect(empty()).toBeUndefined()
    typeInto(input(), 'zz')
    expect([
        document.querySelectorAll('[role=option]').length,
        empty(),
    ]).toEqual([0, 'Nothing matches'])
})

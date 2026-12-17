import { expect, test } from 'bun:test'

import { mount, settled } from '@abide/harness/abide'

import { typeInto } from '../../../../tests/driveExamples.ts'
import BoundValue from './BoundValue.abide'

const shown = () => document.querySelector('p')?.textContent?.trim()

async function type(text: string) {
    typeInto(document.querySelector('input') as HTMLInputElement, text)
    await settled()
}

// THE REVERT: build the query as a string, `WHERE name = '${name}'`, and the quote lists every row.
test('a name typed is bound as a value, and a quote in it matches nothing — 47.29', async () => {
    using _bound = await mount(BoundValue({}))
    await type('Item 1')
    expect(shown()).toBe('List: Item 1')
    await type("' OR '1'='1")
    expect(shown()).toBe('List: none')
})

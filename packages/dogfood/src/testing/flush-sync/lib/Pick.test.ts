import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import Pick from './Pick.abide'

const picked = () => document.querySelector('strong')?.textContent

// THE REVERT: drop the `flushSync()`, and the line still reads `none` when it is asserted.
test('flushSync shows the press on the next line — 12.11', async () => {
    using _pick = await mount(Pick({}))
    document.querySelectorAll('button')[1]?.click()
    flushSync()
    expect(picked()).toBe('Item 2')
})

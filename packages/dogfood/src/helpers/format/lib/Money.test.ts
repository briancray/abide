import { expect, spyOn, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import Money from './Money.abide'

const money = () => document.querySelector('p')?.textContent

function type(value: string) {
    const field = document.querySelector('input') as HTMLInputElement
    field.value = value
    field.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
}

// 52.1, 52.6 — AN EMPTY AMOUNT READS AS A DASH, AND A NEW AMOUNT BUILDS NOTHING: the formatter built
// for the first amount writes every one after it. THE REVERT: build the `Intl.NumberFormat` per call —
// `formatters: 1` where 0 is due.
test('an empty amount reads as a dash, and a new one builds nothing', async () => {
    using _money = await mount(Money({}))
    expect(money()).toBe('Money: $1,234.50')
    type('')
    expect(money()).toBe('Money: —')
    const built = spyOn(Intl, 'NumberFormat')
    type('99')
    // Read before the restore, which clears what the spy recorded.
    const formatters = built.mock.calls.length
    built.mockRestore()
    expect(money()).toBe('Money: $99.00')
    expect(`formatters: ${formatters}`).toBe('formatters: 0')
})

import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import DigitKeys from './DigitKeys.abide'

function press(key: string, code: string): void {
    document.body.dispatchEvent(
        new KeyboardEvent('keydown', {
            key,
            code,
            bubbles: true,
            cancelable: true,
        }),
    )
    flushSync()
}
const picked = () => document.querySelector('p')?.textContent

// 53.6 — A BINDING WRITTEN AS ITS `code` IS MATCHED BY WHERE THE KEY SITS, NOT WHAT IT TYPES.
// THE REVERT: match a code binding on `key`, and the French & on Digit1 picks nothing (Digit2 stays).
test('the number row is matched by where its keys sit, on any layout — 53.6', async () => {
    using _keys = await mount(DigitKeys({}))
    expect(picked()).toBe('Picked: none')
    press('2', 'Digit2')
    expect(picked()).toBe('Picked: Digit2')
    // A French keyboard types & on the 1 of the number row: still Digit1.
    press('&', 'Digit1')
    expect(picked()).toBe('Picked: Digit1')
})

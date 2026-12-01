// 32.114, 32.117 — A SPREAD'S `value` IN A TEXTAREA is a slot of its own.

import { expect, test } from 'bun:test'

import { NotLanded } from '#shared/reactive/NotLanded.ts'
import { spreadText } from '#shared/spread.ts'

// THE REVERT: read the member unguarded; `NotLanded` throws out of the markup around the textarea.
test('a spread whose value has not landed carries no text — 32.114, 32.117', () => {
    const held = {
        get value(): string {
            throw new NotLanded({}, 'held')
        },
    }
    expect(spreadText(held, [])).toBeUndefined()
    expect(spreadText({ value: 'kept' }, [])).toBe('kept')
    const broken = {
        get value(): string {
            throw new Error('broken')
        },
    }
    expect(() => spreadText(broken, [])).toThrow('broken')
})

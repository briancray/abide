import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import HoverHint from './HoverHint.abide'

// 52.67 — A SLICE IS DESCRIBED BY ITS HINT: label, value and share. THE REVERT: write the hint with
// the value alone — 'Apples: 66' where its share is due.
test('a slice is described by its label, its value and its share — 52.67', async () => {
    using _ring = await mount(HoverHint({}))
    expect(
        document
            .querySelector('[data-pie-slice]')
            ?.getAttribute('aria-description'),
    ).toBe('Apples: 66 (50.8%)')
})

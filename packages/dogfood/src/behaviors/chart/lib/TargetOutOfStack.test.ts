import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import TargetOutOfStack from './TargetOutOfStack.abide'

// 52.54 — THE TARGET IS IN NO STACK, drawn at its own values: 70, 75 and 80 on an axis the stack of
// Apples and Plums tops at 80. THE REVERT: drop the target's `stack: false` — it stands on Plums, and
// the axis runs to 160.
test('the target is drawn at its own values, not on top of the stack — 52.54', async () => {
    using _chart = await mount(TargetOutOfStack({}))
    const d =
        document.querySelector('[data-chart-line]')?.getAttribute('d') ?? ''
    expect(d).toBe('M0,30L300,15L600,0')
})

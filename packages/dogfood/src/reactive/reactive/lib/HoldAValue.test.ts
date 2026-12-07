import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import HoldAValue from './HoldAValue.abide'

// 31.1, 31.2 — A WRITE BY NAME IS A WRITE, AND A READ BY NAME FOLLOWS IT: the press writes `count`,
// and Count reads it. THE REVERT: read `count.peek()` in the markup — Count stays 1.
test('a write by name moves what reads it — 31.2', async () => {
    using _count = await mount(HoldAValue({}))
    const count = () => document.querySelector('p')?.textContent
    expect(count()).toBe('Count: 1')
    document.querySelector('button')?.click()
    flushSync()
    expect(count()).toBe('Count: 2')
})

import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount, settled } from '@abide/harness/abide'

import Args from './Args.abide'

const shown = () => document.querySelector('p')?.textContent

// THE REVERT: call `square({ n: 2 })` whatever `n` is, and Square of 1 reads 4.
test('each press loads the square its args name — 16.6', async () => {
    using _args = await mount(Args({}))
    expect(shown()).toBe('Square of 0: 0')
    const press = () => {
        document.querySelector('button')?.click()
        flushSync()
    }
    press()
    await settled()
    expect(shown()).toBe('Square of 1: 1')
    press()
    await settled()
    expect(shown()).toBe('Square of 2: 4')
})

import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import OneOpen from './OneOpen.abide'

const buttons = () => [...document.querySelectorAll('button')]
const hidden = () =>
    [...document.querySelectorAll('p')].map((text) =>
        text.hasAttribute('hidden'),
    )

// THE REVERT: `multiple: true` on the accordion leaves Text 1 showing — [false, false].
test('opening a section closes the one open', async () => {
    using _sections = await mount(OneOpen({}))
    expect(hidden()).toEqual([true, true])
    buttons()[0]!.click()
    flushSync()
    expect(hidden()).toEqual([false, true])
    buttons()[1]!.click()
    flushSync()
    expect(hidden()).toEqual([true, false])
    buttons()[1]!.click()
    flushSync()
    expect(hidden()).toEqual([true, true])
})

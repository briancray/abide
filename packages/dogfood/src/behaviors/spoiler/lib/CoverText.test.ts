import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import CoverText from './CoverText.abide'

const cover = () => document.querySelector('button') as HTMLButtonElement
const answer = () => document.querySelector('span') as HTMLElement

// THE REVERT: drop the cover's press handler and the answer stays hidden — `hidden` reads true.
test('the answer is hidden behind its cover until the cover is pressed', async () => {
    using _cover = await mount(CoverText({}))
    expect(answer().hidden).toBe(true)
    expect(cover().hidden).toBe(false)
    cover().focus()
    cover().click()
    flushSync()
    await Promise.resolve()
    expect([answer().hidden, cover().hidden]).toEqual([false, true])
    expect(answer().hasAttribute('data-open')).toBe(true)
    expect(document.activeElement).toBe(answer())
})

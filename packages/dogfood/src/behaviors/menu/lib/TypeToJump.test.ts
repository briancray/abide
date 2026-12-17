import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import { press } from '../../../../tests/driveExamples.ts'
import TypeToJump from './TypeToJump.abide'

// 50.40 — A LETTER MOVES FOCUS TO THE NEXT ITEM STARTING WITH WHAT WAS TYPED, and letters typed within
// 500 ms are one word. THE REVERTS: drop the typed text, and `c` moves nothing; match each letter
// alone, and the `a` of `ba` jumps to Apple.
test('typing moves focus to the item whose text starts with it', async () => {
    using _menu = await mount(TypeToJump({}))
    const menu = document.querySelector('[role=menu]') as HTMLElement
    press('ArrowDown', {
        on: document.querySelector('[aria-haspopup=menu]') as HTMLElement,
    })
    press('c', { on: menu })
    expect(document.activeElement?.textContent).toBe('Cherry')
    await Bun.sleep(600)
    press('b', { on: menu })
    press('a', { on: menu })
    expect(document.activeElement?.textContent).toBe('Banana')
})

import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import TypeToJump from './TypeToJump.abide'

const key = (target: Element, name: string) =>
    target.dispatchEvent(
        new KeyboardEvent('keydown', { key: name, bubbles: true }),
    )

// 50.40 — A LETTER MOVES FOCUS TO THE NEXT ITEM STARTING WITH WHAT WAS TYPED, and letters typed within
// 500 ms are one word. THE REVERTS: drop the typed text, and `c` moves nothing; match each letter
// alone, and the `a` of `ba` jumps to Apple.
test('typing moves focus to the item whose text starts with it', async () => {
    using _menu = await mount(TypeToJump({}))
    const menu = document.querySelector('[role=menu]') as HTMLElement
    key(
        document.querySelector('[aria-haspopup=menu]') as HTMLElement,
        'ArrowDown',
    )
    flushSync()
    key(menu, 'c')
    expect(document.activeElement?.textContent).toBe('Cherry')
    await Bun.sleep(600)
    key(menu, 'b')
    key(menu, 'a')
    expect(document.activeElement?.textContent).toBe('Banana')
})

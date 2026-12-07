import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import WindowWhileShown from './WindowWhileShown.abide'

function pressAKey(): void {
    dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }))
    flushSync()
}

const keys = () => [...document.querySelectorAll('p')].at(-1)?.textContent

// 39.23 — A `<window>` LISTENS WHILE ITS COMPONENT IS MOUNTED, AND NO LONGER: a key counts while Keys
// is shown, and not once it is hidden. THE REVERT: add the listener without removing it when the
// component leaves — Keys reads 2 where 1 is due.
test('a window listener goes when its component leaves — 39.23', async () => {
    using _keys = await mount(WindowWhileShown({}))
    pressAKey()
    expect(keys()).toBe('Keys: 1')
    document.querySelector('button')?.click()
    flushSync()
    pressAKey()
    expect(keys()).toBe('Keys: 1')
})

import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { createApp } from '@abide/abide/server'
import { mount, settled } from '@abide/harness/abide'

import Private from './Private.abide'

// The file's path below `src`, then the handler's name.
const LOAD = '/__abide/handlers/handlers/mount-paths/lib/Private/load'

// THE REVERT: answer a private handler at its file's path without `/__abide/handlers`, and the
// address answers 404.
test('a private handler answers below /__abide/handlers — 16.70, 23.14', async () => {
    await using app = await createApp()
    const answer = await app.fetch(
        new Request(`http://docs.invalid${LOAD}?id=1`),
    )
    expect(await answer.json()).toBe('Text 1')
}, 60_000)

test('the file calls its private handler by name — 16.70', async () => {
    using _private = await mount(Private({}))
    expect(document.querySelector('p')?.textContent).toBe('Value: none')
    document.querySelector('button')?.click()
    flushSync()
    await settled()
    expect(document.querySelector('p')?.textContent).toBe('Value: Text 1')
})

import { expect, test } from 'bun:test'

import { mount, settled } from '@abide/harness/abide'

import Save from './Save.abide'

// THE REVERT: resolve `settled` once the effects are flushed, without waiting on the call in flight,
// and the line still reads `Saved at: never`.
test('settled waits for the save a press started — 38.198', async () => {
    using _save = await mount(Save({}))
    document.querySelector('button')?.click()
    await settled()
    expect(document.querySelector('p')?.textContent).toMatch(
        /^Saved at: \d\d:\d\d:\d\d$/,
    )
})

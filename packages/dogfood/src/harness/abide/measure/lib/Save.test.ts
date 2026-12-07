import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount, settled } from '@abide/harness/abide'

import Save from './Save.abide'

// THE REVERT: close the case when the body returns, as `measure` once did — the save is never
// waited on, and `nodesCreated` reads 0.
test('an awaited save is counted to the line its answer puts up — 43.50', async () => {
    using _save = await mount(Save({}))
    const work = await measure(async () => {
        document.querySelector('button')?.click()
        await settled()
        flushSync()
    })
    expect(document.querySelector('.status')?.textContent).toBe('Saved: Text 1')
    expect(work.nodesCreated).toBe(2)
})

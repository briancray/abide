import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

import load from '../load.rpc.ts'

// THE REVERT: return ITEM whatever the role, and user 2 reads `Secret 1`.
test('an owner is sent the secret — 26.26', async () => {
    await using app = await createApp()
    const item = await app.run(async () => await load(), {
        principal: { id: '1' },
    })
    expect(item.secret).toBe('Secret 1')
})

test('anyone else is sent the rest, and no secret — 26.26', async () => {
    await using app = await createApp()
    const item = await app.run(async () => await load(), {
        principal: { id: '2' },
    })
    expect(item.text).toBe('Text 1')
    expect(item.secret).toBeUndefined()
})

import { expect, test } from 'bun:test'

import { principal } from '@abide/abide'
import { createApp } from '@abide/abide/server'

// The `onPrincipal` `/ambients/principal`'s sign-in files.
// THE REVERT: return `undefined` from that hook and `name` is undefined.
test('the claims resolve to the user they name — 26.26', async () => {
    await using app = await createApp()
    const user = await app.run(async () => await principal.resolved, {
        principal: { id: '2' },
    })
    expect(user.name).toBe('User 2')
    expect(user.role).toBe('member')
})

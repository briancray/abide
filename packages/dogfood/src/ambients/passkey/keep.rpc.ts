import { passkey, rpc } from '@abide/abide/server'

import { PASSKEYS } from './lib/PASSKEYS.server.ts'

/** Anyone may try this page, so the oldest leaves past these. */
const MOST = 100

export default rpc.POST(
    async (created: RegistrationResponseJSON) => {
        const made = await passkey.verify(created)
        PASSKEYS.set(made.id, { ...made, user: '1' })
        for (const id of PASSKEYS.keys())
            if (PASSKEYS.size > MOST) PASSKEYS.delete(id)
    },
    { description: 'Keeps a new passkey for user 1.' },
)

import { principal } from '@abide/abide'
import { passkey, rpc } from '@abide/abide/server'

import { PASSKEYS } from './lib/PASSKEYS.server.ts'

export default rpc.POST(
    async (signed: AuthenticationResponseJSON) => {
        const kept = PASSKEYS.get(signed.id)
        const { counter } = await passkey.verify(signed, kept)
        if (kept === undefined) return
        kept.counter = counter
        await principal.set({ id: kept.user })
    },
    { description: 'Signs in whoever a passkey is kept for.' },
)

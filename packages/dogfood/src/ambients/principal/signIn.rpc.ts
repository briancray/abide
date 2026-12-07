import { principal, refuse } from '@abide/abide'
import { onPrincipal, rpc } from '@abide/abide/server'

import { USERS } from './lib/USERS.server.ts'

/** Seals the user's id into the cookie, and nothing else. */
export default rpc.POST(
    async ({ id }: { id: string }) => {
        const user = USERS.find((one) => one.id === id)
        if (user === undefined) return refuse(401, 'No such user.')
        await principal.set({ id: user.id })
    },
    { description: 'Signs a user in by id.' },
)

// Every request after it reads the user the sealed id names.
onPrincipal((claims) => {
    const { id } = claims as { id: string }
    const user = USERS.find((one) => one.id === id)
    return user && { name: user.name, role: user.role }
})

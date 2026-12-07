import { refuse } from '@abide/abide'
import { reachable, rpc } from '@abide/abide/server'

import { remoteOrigin } from './lib/remoteOrigin.server.ts'

/** Refuses at once while the remote is down, rather than waiting on every call. */
export default rpc.POST(
    async ({ id }: { id: number }) => {
        const origin = remoteOrigin()
        const asked = performance.now()
        if (!(await reachable(origin))) {
            const waited = Math.round(performance.now() - asked)
            return refuse(
                503,
                `The remote is unreachable — refused in ${waited} ms.`,
            )
        }
        await fetch(`${origin}/items/${id}`, { method: 'POST' })
    },
    { description: 'Copies an item to the remote, where it is reachable.' },
)

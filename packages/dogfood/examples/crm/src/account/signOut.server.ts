import { principal } from '@abide/abide'
import { rpc } from '@abide/abide/server'

export const signOut = rpc.POST(() => principal.clear(), {
    description: 'Signs out.',
})

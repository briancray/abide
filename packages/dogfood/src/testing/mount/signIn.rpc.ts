import { principal } from '@abide/abide'
import { rpc } from '@abide/abide/server'

export default rpc.POST(() => principal.set({ id: '1' }))

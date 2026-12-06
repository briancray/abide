import { rpc } from '@abide/abide/server'

export default rpc.POST(() => crypto.randomUUID().slice(0, 8))

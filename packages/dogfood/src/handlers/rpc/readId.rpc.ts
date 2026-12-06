import { rpc } from '@abide/abide/server'

export default rpc(() => crypto.randomUUID().slice(0, 8))

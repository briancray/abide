import { rpc } from '@abide/abide/server'

export default rpc(() => Bun.version)

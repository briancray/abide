import { rpc } from '@abide/abide/server'

export default rpc.POST((item: { name: string }) => item)

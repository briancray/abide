import { rpc } from '@abide/abide/server'

export default rpc.POST((deal: { name: string; amount: number }) => deal)

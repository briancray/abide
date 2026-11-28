import { rpc } from '@abide/abide/server'

export const saveDeal = rpc.POST((deal: { name: string }) => deal)

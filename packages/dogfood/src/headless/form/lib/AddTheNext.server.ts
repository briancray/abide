import { rpc } from '@abide/abide/server'

export const addDeal = rpc.POST(({ name }: { name: string }) => ({ name }))

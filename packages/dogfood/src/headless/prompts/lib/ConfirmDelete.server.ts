import { rpc } from '@abide/abide/server'

export const deleteDeal = rpc.POST(({ id }: { id: string }) => id)

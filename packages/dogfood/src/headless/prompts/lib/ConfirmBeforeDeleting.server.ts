import { rpc } from '@abide/abide/server'

export const deleteItem = rpc.POST(({ id }: { id: string }) => id)

import { rpc } from '@abide/abide/server'

export const saveNote = rpc.POST(
    ({ note }: { id: string; note: string }) => note,
)

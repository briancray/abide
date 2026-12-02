import { rpc } from '@abide/abide/server'

export const fast = rpc(
    async ({ id }: { id: number }) => {
        await Bun.sleep(500)
        return id
    },
    { tags: ['part'] },
)

export const slow = rpc(
    async ({ id }: { id: number }) => {
        await Bun.sleep(1500)
        return id
    },
    { tags: ['part'] },
)

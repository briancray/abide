import { rpc } from '@abide/abide/server'

export const load = rpc(
    async ({ id }: { id: number }) => {
        await Bun.sleep(1000)
        return `${id} at ${new Date().toLocaleTimeString('en-GB')}`
    },
    { tags: ['stamp'] },
)

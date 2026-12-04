import { rpc } from '@abide/abide/server'

export default rpc(
    async ({ id }: { id: number }) => {
        await Bun.sleep(500)
        return id
    },
    { tags: ['part'] },
)

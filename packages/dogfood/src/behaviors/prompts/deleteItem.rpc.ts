import { rpc } from '@abide/abide/server'

export default rpc.POST(async ({ id }: { id: string }) => {
    await Bun.sleep(1_000)
    return id
})

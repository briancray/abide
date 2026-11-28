import { rpc } from '@abide/abide/server'

export const addDeal = rpc.POST(async ({ name }: { name: string }) => {
    await Bun.sleep(1_500)
    return { name }
})

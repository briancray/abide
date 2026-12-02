import { rpc } from '@abide/abide/server'

export const save = rpc.POST(async () => {
    await Bun.sleep(1000)
    return 'saved'
})

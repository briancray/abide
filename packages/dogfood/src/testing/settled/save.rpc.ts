import { rpc } from '@abide/abide/server'

export default rpc.POST(async () => {
    await Bun.sleep(1000)
    return new Date().toLocaleTimeString('en-GB')
})

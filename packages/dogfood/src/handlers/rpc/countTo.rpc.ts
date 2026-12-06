import { rpc } from '@abide/abide/server'

export default rpc(async function* () {
    for (let number = 1; number <= 5; number += 1) {
        await Bun.sleep(400)
        yield number
    }
})

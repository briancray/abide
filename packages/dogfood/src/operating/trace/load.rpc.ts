import { log } from '@abide/abide'
import { rpc, trace } from '@abide/abide/server'

import { notify } from './lib/notify.ts'

export default rpc(async ({ id }: { id: number }) => {
    log(`item ${id} loaded`)
    await notify(id) // its lines carry the same trace
    return { trace: trace() }
})

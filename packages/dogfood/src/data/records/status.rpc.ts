import { rpc } from '@abide/abide/server'

import { count } from './lib/count.server.ts'

export default rpc(count.status, {
    description: 'When the count last ran, and runs next.',
})

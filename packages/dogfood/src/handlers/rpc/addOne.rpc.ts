import { rpc } from '@abide/abide/server'

import { counter } from './lib/counter.server.ts'

export default rpc.POST(
    () => {
        counter.count += 1
    },
    { refreshes: ['count'] },
)

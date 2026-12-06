import { rpc } from '@abide/abide/server'

import { counter } from './lib/counter.server.ts'

export default rpc(() => counter.count, { tags: ['count'] })

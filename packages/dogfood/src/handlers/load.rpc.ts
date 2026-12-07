import { refuse } from '@abide/abide'
import { rpc } from '@abide/abide/server'

import { ITEMS } from './lib/ITEMS.server.ts'

export default rpc(
    ({ id }: { id: number }) =>
        ITEMS.find((item) => item.id === id) ?? refuse(404),
    { description: 'One item, by id.' },
)

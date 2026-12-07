import { rpc } from '@abide/abide/server'

import { ITEMS } from './lib/ITEMS.server.ts'

export default rpc(
    ({ name }: { name: string }) =>
        ITEMS.filter((item) => item.name.includes(name)),
    { description: 'The items whose name contains `name`.' },
)

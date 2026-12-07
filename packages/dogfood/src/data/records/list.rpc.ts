import { rpc } from '@abide/abide/server'

import { db } from './lib/db.server.ts'
import type { Item } from './lib/items.server.ts'

export default rpc(
    () =>
        db.sql<Item>`SELECT id, name, savedAt FROM items
            ORDER BY id DESC LIMIT 5`,
    {
        tags: ['items'],
        description: 'The last five items saved, newest first.',
    },
)

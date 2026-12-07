import { rpc } from '@abide/abide/server'

import { ITEMS } from './lib/ITEMS.server.ts'

export default rpc(() => ITEMS, {
    description: 'Every item, for the download button.',
    clients: { mcp: false },
})

import { rpc } from '@abide/abide/server'

import { ownersOnly } from './lib/ownersOnly.ts'

export default rpc.POST(async () => 'saved', {
    description: 'Saves, for an owner alone.',
    // Runs before the handler, on every call, in process or not.
    middleware: [ownersOnly],
})

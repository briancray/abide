import { rpc } from '@abide/abide/server'

import { kept } from './lib/kept.server.ts'

export default rpc(() => kept.value, {
    description:
        'The value every visitor reads, or undefined before one is saved.',
})

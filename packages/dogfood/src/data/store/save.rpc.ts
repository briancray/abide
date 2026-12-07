import { rpc } from '@abide/abide/server'

import { kept } from './lib/kept.server.ts'

export default rpc.POST(
    ({ value }: { value: number }) => {
        kept.value = value
    },
    { description: 'Saves the value every visitor reads.' },
)

import { jsonSchema, refuse } from '@abide/abide'
import { rpc } from '@abide/abide/server'

const dealClosed = refuse.named('DealClosed', {
    status: 409,
    message: 'A closed deal does not move.',
    schema: jsonSchema<{ stage: string }>({ type: 'object' }),
})

export const reopenDeal = rpc.POST(() => dealClosed({ stage: 'won' }))

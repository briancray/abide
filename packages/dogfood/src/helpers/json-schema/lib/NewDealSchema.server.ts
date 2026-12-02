import { jsonSchema } from '@abide/abide'
import { rpc } from '@abide/abide/server'

type NewDeal = { name: string; amount: number }
const NEW_DEAL = jsonSchema<NewDeal>({
    type: 'object',
    required: ['name', 'amount'],
    properties: {
        name: { type: 'string', minLength: 2 },
        amount: { type: 'number', minimum: 1 },
    },
})

export const createDeal = rpc.POST(({ name, amount }) => ({ name, amount }), {
    args: NEW_DEAL,
})

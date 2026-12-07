import { jsonSchema } from '@abide/abide'
import { rpc } from '@abide/abide/server'

type Item = { name: string; amount: number }

const ITEM = jsonSchema<Item>({
    type: 'object',
    required: ['name', 'amount'],
    properties: {
        name: { type: 'string', minLength: 2 },
        amount: { type: 'number', minimum: 1 },
    },
})

export default rpc.POST((item: Item) => item, {
    args: ITEM,
})

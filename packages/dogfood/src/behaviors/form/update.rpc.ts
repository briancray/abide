import { jsonSchema } from '@abide/abide'
import { rpc } from '@abide/abide/server'

type Item = { name: string; amount: number }

export default rpc.POST((item: Item) => item, {
    args: jsonSchema<Item>({
        type: 'object',
        properties: {
            name: { type: 'string' },
            amount: { type: 'number' },
        },
    }),
})

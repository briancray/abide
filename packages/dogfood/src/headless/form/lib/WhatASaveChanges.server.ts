import { jsonSchema } from '@abide/abide'
import { rpc } from '@abide/abide/server'

type Deal = { name: string; company: string; amount: number }

export const saveDeal = rpc.POST((deal: Deal) => deal, {
    args: jsonSchema<Deal>({
        type: 'object',
        properties: {
            name: { type: 'string' },
            company: { type: 'string' },
            amount: { type: 'number' },
        },
    }),
})

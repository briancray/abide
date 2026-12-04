import { jsonSchema } from '@abide/abide'
import { rpc } from '@abide/abide/server'

export default rpc.POST(({ name }) => ({ name }), {
    args: jsonSchema<{ name: string }>({
        type: 'object',
        required: ['name'],
        properties: { name: { type: 'string', minLength: 2 } },
    }),
})

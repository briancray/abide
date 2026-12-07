import { principal } from '@abide/abide'
import { rpc } from '@abide/abide/server'

type Item = { text: string; secret?: string }

const ITEM: Item = { text: 'Text 1', secret: 'Secret 1' }

/** The secret is an owner's to read; everyone else gets the rest. */
export default rpc(
    async (): Promise<Item> => {
        const { secret, ...rest } = ITEM
        const { role } = await principal.resolved
        return role === 'owner' ? ITEM : rest
    },
    { description: 'An item, with its secret for an owner alone.' },
)

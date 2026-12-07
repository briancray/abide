import { rpc } from '@abide/abide/server'

const ITEMS = ['Item 1', 'Item 2', 'Item 3']

export default rpc(
    ({ query }: { query: string }) =>
        ITEMS.filter((item) => item.includes(query)),
    { description: 'The items whose name contains `query`.' },
)

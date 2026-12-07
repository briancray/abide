import { rpc } from '@abide/abide/server'

const ITEMS = ['Item 1', 'Item 2', 'Item 3']

/** The tool the recorded model calls. */
export default rpc(
    ({ text }: { text: string }) => ITEMS.filter((item) => item.includes(text)),
    { description: 'The items whose name contains `text`.' },
)

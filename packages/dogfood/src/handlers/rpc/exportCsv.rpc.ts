import { rpc } from '@abide/abide/server'

export default rpc(
    () => new Blob(['name\nItem 1\nItem 2\n'], { type: 'text/csv' }),
)

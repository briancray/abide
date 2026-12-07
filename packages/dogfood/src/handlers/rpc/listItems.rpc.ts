import { rpc } from '@abide/abide/server'

export default rpc(() => ['Item 1', 'Item 2'], { address: '/api/v1/items' })

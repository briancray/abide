import { rpc } from '@abide/abide/server'

export default rpc({ seats: 40 }, { methods: ['GET', 'PUT', 'PATCH'] })

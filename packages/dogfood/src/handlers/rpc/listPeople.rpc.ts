import { rpc } from '@abide/abide/server'

export default rpc(() => ['Ada', 'Grace'], { address: '/api/v1/people' })

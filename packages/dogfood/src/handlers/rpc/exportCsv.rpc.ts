import { rpc } from '@abide/abide/server'

export default rpc(() => new Blob(['name\nAda\nGrace\n'], { type: 'text/csv' }))

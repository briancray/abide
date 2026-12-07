import { authorize, rpc } from '@abide/abide/server'

export default rpc(() => 'loaded', {
    middleware: [authorize({ role: 'owner' })],
    description: 'Loads, for an owner alone.',
})

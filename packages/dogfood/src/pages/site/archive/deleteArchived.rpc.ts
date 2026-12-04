import { rpc } from '@abide/abide/server'

export default rpc.POST(() => ({ deleted: true }), {
    description: 'Deletes the archived notes.',
})

import { rpc } from '@abide/abide/server'

export default rpc.POST(() => 'saved', {
    description: 'Saves an archived item.',
})

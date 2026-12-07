import { rpc } from '@abide/abide/server'

export default rpc.POST(
    async () => {
        // A worker that has stopped answering.
        throw new Error('the worker reset the connection')
    },
    { description: 'Saves, and throws.' },
)

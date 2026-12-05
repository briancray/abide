import { rpc } from '@abide/abide/server'

export default rpc.POST(({ count }) => count, {
    args: (value: unknown) => {
        const { count } = value as { count: number }
        if (!(count > 0)) throw new Error('Count must be above 0')
        return { count }
    },
})

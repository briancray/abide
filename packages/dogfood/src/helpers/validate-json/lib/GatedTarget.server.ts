import { rpc } from '@abide/abide/server'

export const setTarget = rpc.POST(({ target }) => target, {
    args: (value: unknown) => {
        const { target } = value as { target: number }
        if (!(target > 0)) throw new Error('target must be positive')
        return { target }
    },
})

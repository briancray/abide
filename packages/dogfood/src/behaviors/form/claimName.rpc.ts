import { refuse } from '@abide/abide'
import { rpc } from '@abide/abide/server'

const TAKEN = ['Item 1']

export default rpc.POST(({ name }: { name: string }) =>
    TAKEN.includes(name)
        ? refuse.validation<{ name: string }>({ name: ['is taken'] })
        : { name },
)

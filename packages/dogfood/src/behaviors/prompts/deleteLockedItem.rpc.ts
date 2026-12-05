import { refuse } from '@abide/abide'
import { rpc } from '@abide/abide/server'

export default rpc.POST(({ id }: { id: string }) =>
    refuse(409, `${id} is locked.`),
)

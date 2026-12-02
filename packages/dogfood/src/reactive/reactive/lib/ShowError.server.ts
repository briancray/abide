import { refuse } from '@abide/abide'
import { rpc } from '@abide/abide/server'

const closed = refuse.named('Closed', { message: 'It is closed.' })

export const load = rpc(({ open }: { open: boolean }) =>
    open ? 'loaded' : closed(),
)

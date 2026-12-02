import { refuse } from '@abide/abide'
import { rpc } from '@abide/abide/server'

const tooShort = refuse.named('TooShort', {
    message: 'Say more than that.',
})

export const logCall = rpc.POST(({ note }: { note: string }) =>
    note.length < 20 ? tooShort() : { note },
)

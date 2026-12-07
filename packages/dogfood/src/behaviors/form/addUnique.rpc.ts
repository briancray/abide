import { refuse } from '@abide/abide'
import { rpc } from '@abide/abide/server'

const nameTaken = refuse.named('NameTaken', {
    status: 409,
    message: 'Something of that name exists already.',
})

export default rpc.POST(({ name }: { name: string }) =>
    name === 'Item 1' ? nameTaken() : { name },
)

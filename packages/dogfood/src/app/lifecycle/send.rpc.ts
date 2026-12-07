import { refuse } from '@abide/abide'
import { rpc } from '@abide/abide/server'

/** The mailer is down, so the message never sends. */
export default rpc.POST(() => refuse(502, 'the mailer refused the message'), {
    description: 'Sends a message.',
})

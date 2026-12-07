import { refuse } from '@abide/abide'
import { request, rpc } from '@abide/abide/server'

// Stands in for a server that is down: a call's first send is answered 503,
// and its next is taken.
const answered = new Set<string>()

export default rpc.POST((_value: { text: string }) => {
    const key = request().headers.get('idempotency-key') ?? ''
    if (answered.has(key)) return
    answered.add(key)
    return refuse(503)
})

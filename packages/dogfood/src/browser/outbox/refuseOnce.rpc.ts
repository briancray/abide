import { refuse } from '@abide/abide'
import { request, rpc } from '@abide/abide/server'

// Stands in for a server that is down, then busy: a call's first send is answered 503, its second
// refused, and its third taken.
const sends = new Map<string, number>()

export default rpc.POST(({ note }: { note: string }) => {
    const key = request().headers.get('idempotency-key') ?? ''
    const send = (sends.get(key) ?? 0) + 1
    sends.set(key, send)
    if (send === 1) return refuse(503)
    if (send === 2) return refuse(409, 'Busy')
    return { note }
})

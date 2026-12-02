import { rpc } from '@abide/abide/server'

type Call = { id: string; note: string }
const CALLS: Call[] = [{ id: 'c1', note: 'Wants a two-year term.' }]

export const listCalls = rpc(() => CALLS)

export const logCall = rpc.POST((_call: Call) => {})

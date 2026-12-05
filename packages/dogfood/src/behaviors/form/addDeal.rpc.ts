import { rpc } from '@abide/abide/server'

export default rpc.POST(({ name }: { name: string }) => ({ name }))

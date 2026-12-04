import { rpc } from '@abide/abide/server'

export default rpc.POST(({ id }: { id: string }) => id)

import { rpc } from '@abide/abide/server'

export default rpc.POST(({ value }: { value: string }) => value)

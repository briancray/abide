import { rpc } from '@abide/abide/server'

export default rpc(({ n }: { n: number }) => n * n)

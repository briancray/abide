import { rpc } from '@abide/abide/server'

export default rpc.POST(
    async ({ file }: { file: File }) => (await file.bytes()).length,
    { maxBodySize: 50 * 1024 * 1024 },
)

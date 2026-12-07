import { fetchAndHandle, pipe } from '@abide/abide'
import { rpc } from '@abide/abide/server'

import { serviceOrigin } from './lib/serviceOrigin.server.ts'

const ask = pipe(
    [
        (id: number, { signal }: { signal: AbortSignal }) =>
            fetchAndHandle<{ id: number; name: string }>(
                `${serviceOrigin()}/items/${id}`,
                { signal },
            ),
    ],
    { concurrency: 4, retries: 2 },
)

export default rpc(({ id }: { id: number }) => ask(id), {
    global: true,
    ttl: 60_000,
    description: 'One item, from another service.',
})

import { render, response, rpc } from '@abide/abide/server'

import Sheet from './lib/Sheet.abide'

export default rpc(async ({ name }: { name: string }) =>
    response.page(await render(Sheet({ name }))),
)

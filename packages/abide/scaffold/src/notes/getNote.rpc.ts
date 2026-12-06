import { refuse } from '@abide/abide'
import { principal, rpc } from '@abide/abide/server'

import { notes } from './lib/notes.server.ts'

/** One of this browser's notes, or a 404 the page's error.abide paints. */
export default rpc(
    ({ id }: { id: number }) =>
        notes({ id, owner: principal.caller.get() })[0] ?? refuse.notFound(),
    { description: 'One note, by its id.' },
)

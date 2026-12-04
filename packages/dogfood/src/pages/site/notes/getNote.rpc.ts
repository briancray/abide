import { refuse } from '@abide/abide'
import { rpc } from '@abide/abide/server'

import { NOTES } from './lib/NOTES.server.ts'

export default rpc(
    ({ id }: { id: string }) =>
        NOTES.find((note) => note.id === id) ?? refuse.notFound(),
    { description: 'One note, by its id.' },
)

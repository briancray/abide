import { principal, rpc } from '@abide/abide/server'

import { notes } from './lib/notes.server.ts'

/** Adds a note, and every page reading `notes` loads it again. */
export default rpc.POST(
    ({ text }: { text: string }) => {
        const [added] = notes.insert({ owner: principal.caller.get(), text })
        return added
    },
    { description: 'Adds a note.', refreshes: ['notes'] },
)

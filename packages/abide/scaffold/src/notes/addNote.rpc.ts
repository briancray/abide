import { refuse } from '@abide/abide'
import { principal, rpc } from '@abide/abide/server'

import { notes } from './lib/notes.server.ts'

/** Adds a note, and every page reading `notes` loads it again. */
export default rpc.POST(
    ({ text }: { text: string }) => {
        // A refusal is an answer: the caller is told why, and nothing is written.
        if (text.trim() === '') return refuse(422, 'A note needs some text.')
        const [added] = notes.insert({ owner: principal.caller.get(), text })
        return added
    },
    { description: 'Adds a note.', refreshes: ['notes'] },
)

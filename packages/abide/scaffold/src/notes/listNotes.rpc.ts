import { principal, rpc } from '@abide/abide/server'

import { notes } from './lib/notes.server.ts'

/** This browser's notes, newest first. Its path is its address: /notes/listNotes. */
export default rpc(() => notes({ owner: principal.caller.get() }).reverse(), {
    description: "This browser's notes, newest first.",
    // 16.89 — read again when a write names this tag in its `refreshes`.
    tags: ['notes'],
})

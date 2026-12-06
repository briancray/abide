import { refuse } from '@abide/abide'
import { principal, rpc } from '@abide/abide/server'

import { todos } from './lib/todos.server.ts'

/** Adds a todo at the end of the list, and every page reading `todos` loads it again. */
export default rpc.POST(
    ({ text }: { text: string }) => {
        // A refusal is an answer: the caller is told why, and nothing is written.
        if (text.trim() === '') return refuse(422, 'A todo needs some text.')
        const owner = principal.caller.get()
        const last = todos({ owner }).reduce(
            (highest, todo) => Math.max(highest, todo.position),
            0,
        )
        const [added] = todos.insert({
            owner,
            text: text.trim(),
            position: last + 1,
        })
        return added
    },
    { description: 'Adds a todo.', refreshes: ['todos'] },
)

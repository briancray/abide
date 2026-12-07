import { refuse } from '@abide/abide'
import { principal, rpc } from '@abide/abide/server'

import { todos } from './lib/todos.server.ts'

/** Marks a todo done or not, or renames it. */
export default rpc.PATCH(
    ({ id, done, text }: { id: number; done?: boolean; text?: string }) => {
        const owner = principal.caller.get()
        if (todos({ id, owner }).length === 0) return refuse.notFound()
        if (text !== undefined && text.trim() === '')
            return refuse(422, 'A todo needs some text.')
        todos.update({
            id,
            ...(done === undefined ? {} : { done }),
            ...(text === undefined ? {} : { text: text.trim() }),
        })
    },
    { description: 'Marks a todo done, or renames it.', refreshes: ['todos'] },
)

import { principal, rpc } from '@abide/abide/server'

import { todos } from './lib/todos.server.ts'

/** Deletes one of this browser's todos. */
export default rpc.DELETE(
    ({ id }: { id: number }) => {
        todos.delete({ id, owner: principal.caller.get() })
    },
    { description: 'Deletes a todo.', refreshes: ['todos'] },
)

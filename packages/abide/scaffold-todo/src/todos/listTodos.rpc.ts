import { principal, rpc } from '@abide/abide/server'

import { todos } from './lib/todos.server.ts'

/** This browser's todos, in the order it put them. Its path is its address: /todos/listTodos. */
export default rpc(
    () =>
        todos({ owner: principal.caller.get() }).sort(
            (one, two) => one.position - two.position,
        ),
    {
        description: "This browser's todos, in order.",
        // 16.89 — read again when a write names this tag in its `refreshes`.
        tags: ['todos'],
    },
)

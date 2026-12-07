import { principal, rpc } from '@abide/abide/server'

import { todos } from './lib/todos.server.ts'

/** Deletes every todo this browser has marked done, answering how many. */
export default rpc.POST(
    () => todos.delete({ owner: principal.caller.get(), done: true }),
    { description: 'Deletes every done todo.', refreshes: ['todos'] },
)

import { principal, rpc } from '@abide/abide/server'

import { todos } from './lib/todos.server.ts'

/**
 * Puts the todos `ids` names in that order. The places they held are handed back among them, so
 * reordering the todos a filter shows leaves every other one where it was.
 */
export default rpc.POST(
    ({ ids }: { ids: number[] }) => {
        const mine = todos({ id: ids, owner: principal.caller.get() })
        const places = mine
            .map((todo) => todo.position)
            .sort((one, two) => one - two)
        const moved = ids.filter((id) => mine.some((todo) => todo.id === id))
        todos.update(
            moved.map((id, at) => ({ id, position: places[at] as number })),
        )
    },
    { description: 'Puts todos in a new order.', refreshes: ['todos'] },
)

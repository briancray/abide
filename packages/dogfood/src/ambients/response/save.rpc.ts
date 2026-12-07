import { response, rpc } from '@abide/abide/server'

let nextId = 1

/** Answers 201, and where the new item lives. */
export default rpc.POST(
    async ({ text }: { text: string }) => {
        const item = { id: nextId, text }
        nextId += 1
        response().status = 201
        response().headers.set('location', `/items/${item.id}`)
        return item
    },
    { description: 'Saves an item.' },
)

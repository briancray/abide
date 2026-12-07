import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// THE REVERT: annotate `search`'s parameter `{ name?: string }`, and `required` reads false.
test('the handler is an operation, with its sentence and type — 19.21, 20.6, 20.13', async () => {
    await using app = await createApp()
    const answer = await app.fetch(
        new Request('http://docs.invalid/__abide/openapi.json'),
    )
    const document = await answer.json()
    const operation = document.paths['/handlers/search'].get
    expect(operation.operationId).toBe('get_handlers_search')
    expect(operation.description).toBe('The items whose name contains `name`.')
    expect(operation.parameters).toEqual([
        {
            name: 'name',
            in: 'query',
            required: true,
            schema: { type: 'string' },
        },
    ])
}, 60_000)

import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// THE REVERT: drop `clients: { mcp: false }` from `list.rpc.ts`, and the tool is listed.
test('a handler kept off mcp is no tool, and its address still answers — 20.3', async () => {
    await using app = await createApp()
    const listing = await app.fetch(
        new Request('http://docs.invalid/__abide/mcp', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                method: 'tools/list',
            }),
        }),
    )
    const { tools } = (await listing.json()).result
    const names = tools.map((tool: { name: string }) => tool.name)
    expect(names).toContain('get_handlers_search')
    expect(names).not.toContain('get_handlers_list')
    const called = await app.fetch(
        new Request('http://docs.invalid/handlers/list'),
    )
    expect(called.status).toBe(200)
}, 60_000)

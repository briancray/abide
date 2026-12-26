// 19.36, 16.144 — A WRITE OF A SOURCE'S FACE IS HELD TO WHAT ITS MEMBER TAKES, as an `Rpc`'s args are to
// its annotation: the build derives each verb's schema off its member's type, so OpenAPI and MCP
// publish it and the wire refuses what does not hold.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import type { JsonValue } from '../src/shared/JsonValue.ts'
import { builtHandlers, serveApp } from './builtApp.ts'

const FILES = {
    'lib/db.ts': `import { database } from '@abide/abide/server'
export default database('main', {
    migrations: ['CREATE TABLE notes (id TEXT PRIMARY KEY, title TEXT NOT NULL, stars INTEGER)'],
})
`,
    'notes.rpc.ts': `import { rpc, table } from '@abide/abide/server'
import db from './lib/db.ts'
type Note = { id: string; title: string; stars: number | null }
export default rpc(table<Note>(db, 'notes'))
`,
    'scale.rpc.ts': `import { job, rpc } from '@abide/abide/server'
export default rpc(job((input: { times: number }) => ({ doubled: input.times * 2 }), { name: 'scale', every: 3_600_000 }))
`,
    'double.rpc.ts': `import { rpc } from '@abide/abide/server'
import { pipe } from '@abide/abide'
export default rpc(pipe([(n: number) => ({ doubled: n * 2 })]))
`,
    'events.rpc.ts': `import { rpc } from '@abide/abide/server'
import { ledger } from '@abide/abide'
export default rpc(ledger<{ kind: string }>())
`,
    'theme.rpc.ts': `import { rpc } from '@abide/abide/server'
export default rpc({ mode: 'dark' }, { methods: ['GET', 'PUT', 'PATCH'] })
`,
    'board.rpc.ts': `import { rpc } from '@abide/abide/server'
import { memo } from '@abide/abide'
const board = memo((args: { id: string }) => ({ id: args.id, count: 0 }), { global: true })
export default rpc(board, { methods: ['GET', 'PUT', 'PATCH', 'POST'] })
`,
}

let served: Awaited<ReturnType<typeof serveApp>>

beforeAll(async () => {
    served = await serveApp(FILES)
})
afterAll(() => served?.stop())

/** What the served app answers `method` at `path` with `body`: its status and its JSON. */
async function sent(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
): Promise<[number, unknown]> {
    const answer = await fetch(`${served.base}${path}`, {
        method,
        headers: { 'content-type': 'application/json', ...headers },
        body: body === undefined ? null : JSON.stringify(body),
    })
    const text = await answer.text()
    return [answer.status, text === '' ? undefined : JSON.parse(text)]
}

/** The schema the build kept for `method` at `address`, and the one of what it answers. */
async function kept(
    method: string,
    address: string,
): Promise<{ args: JsonValue | undefined; result: JsonValue | undefined }> {
    for (const row of await builtHandlers(served.app))
        if (row.method === method && row.address === address)
            return { args: row.args, result: row.result }
    throw new Error(`no ${method} ${address}`)
}

// 19.36 — EACH WRITE'S SCHEMA IS ITS MEMBER'S. THE REVERT: answer `undefined` for a verb that is not
// the `rpc`'s own in `ownVerb`; every `args` is `undefined`.
test('each write of a source publishes what its member takes and answers — 19.36', async () => {
    const run = await kept('POST', '/scale')
    expect(run.args).toMatchObject({
        properties: {
            given: {
                minItems: 0,
                maxItems: 1,
                items: {
                    properties: { times: { type: 'number' } },
                    required: ['times'],
                },
            },
        },
    })
    // 19.22 — `progress` is `unknown`, and absent between runs.
    expect((run.result as { required: string[] }).required).not.toContain(
        'progress',
    )
    expect(await kept('POST', '/events')).toMatchObject({
        args: {
            properties: {
                given: { items: { properties: { kind: { type: 'string' } } } },
                key: { type: 'string' },
            },
            required: ['given'],
        },
        result: { type: 'number' },
    })
    const upsert = (await kept('PUT', '/notes')).args as {
        properties: { given: { items: { anyOf: { type: string }[] } } }
    }
    expect(
        upsert.properties.given.items.anyOf.map((shape) => shape.type),
    ).toEqual(['object', 'array'])
    expect((await kept('PATCH', '/board')).args).toMatchObject({
        properties: { given: { maxItems: 1 }, ops: { type: 'array' } },
        required: ['given', 'ops'],
    })
})

// 20.10, 20.5 — and OpenAPI publishes it as the request's body. THE REVERT is the one above.
test("a source's writes are published with their bodies — 19.36, 20.10", async () => {
    const [, document] = (await sent('GET', '/__abide/openapi.json')) as [
        number,
        { paths: Record<string, Record<string, { requestBody?: unknown }>> },
    ]
    expect(document.paths['/double']?.post?.requestBody).toMatchObject({
        content: {
            'application/json': {
                schema: {
                    properties: { given: { items: { type: 'number' } } },
                },
            },
        },
    })
})

// 15.8, 19.36 — WHAT DOES NOT HOLD IS REFUSED BEFORE THE WRITE RUNS. THE REVERT is `ownVerb`'s: the job
// runs on `'two'` and answers 200.
test('a write whose args do not hold is refused at 422 — 19.36', async () => {
    const answered: Record<string, number> = {}
    const say = async (
        name: string,
        ...call: Parameters<typeof sent>
    ): Promise<void> => {
        answered[name] = (await sent(...call))[0]
    }
    const match = (given: unknown) =>
        `/notes?given=${encodeURIComponent(JSON.stringify(given))}`
    const note = { id: 'a', title: 'A', stars: 1 }
    await say('run', 'POST', '/scale', { given: [{ times: 2 }] })
    await say('run text', 'POST', '/scale', { given: ['two'] })
    await say('push text', 'POST', '/double', { given: ['x'] })
    await say('upsert', 'PUT', '/notes', { given: [note] })
    await say('upsert rows', 'PUT', '/notes', {
        given: [[{ ...note, id: 'b' }]],
    })
    await say('upsert number', 'PUT', '/notes', {
        given: [{ ...note, title: 4 }],
    })
    await say('upsert nothing', 'PUT', '/notes', {})
    await say('update', 'PATCH', '/notes', { given: [{ id: 'a', stars: 2 }] })
    await say('delete number', 'DELETE', match([{ id: 4 }]))
    await say('delete', 'DELETE', match([{ stars: { gt: 1 } }]))
    await say('set', 'PUT', '/theme', { given: [{ mode: 'light' }] })
    await say('set number', 'PUT', '/theme', { given: [{ mode: 5 }] })
    await say('patch', 'PATCH', '/board', {
        given: [{ id: 'x' }],
        ops: [{ op: 'replace', path: '/count', value: 9 }],
    })
    await say('patch nothing', 'PATCH', '/board', { given: [{ id: 'x' }] })
    await say('refresh', 'POST', '/board', { given: [] })
    expect(answered).toEqual({
        run: 200,
        'run text': 422,
        'push text': 422,
        upsert: 200,
        'upsert rows': 200,
        'upsert number': 422,
        'upsert nothing': 422,
        update: 200,
        'delete number': 422,
        delete: 200,
        set: 200,
        'set number': 422,
        patch: 200,
        'patch nothing': 422,
        refresh: 200,
    })
    // The match reached the table as the one it was: the row at two stars went, and `b` stayed.
    const [, rows] = await sent('GET', '/notes')
    expect((rows as { id: string }[]).map((row) => row.id)).toEqual(['b'])
})

const JSON_PATCH = { 'content-type': 'application/json-patch+json' }

// 16.115 — A VALUE'S `PATCH` IS RFC 5789's: the patch alone is the body, and the args stand in the URL as
// its `GET`'s do. THE REVERT: read a JSON Patch body as the envelope; every one answers 422.
test('a value is patched by a bare JSON Patch, its args in the URL — 16.115', async () => {
    const [status] = await sent(
        'PATCH',
        '/board?id=bare',
        [{ op: 'replace', path: '/count', value: 7 }],
        JSON_PATCH,
    )
    expect(status).toBeLessThan(300)
    expect(await sent('GET', '/board?id=bare')).toEqual([
        200,
        { id: 'bare', count: 7 },
    ])
    expect((await sent('GET', '/board?id=other'))[1]).toEqual({
        id: 'other',
        count: 0,
    })
})

// 16.115 — A PATCH LANDS WHOLE OR NOT AT ALL. THE REVERT: drop the `patchedCopy` ahead of `applyPatch` in
// `rpc.ts`; the first operation stays and `count` reads 9.
test('a patch one of whose operations fails changes nothing — 16.115', async () => {
    const [status] = await sent(
        'PATCH',
        '/board?id=whole',
        [
            { op: 'replace', path: '/count', value: 9 },
            { op: 'test', path: '/id', value: 'someone else' },
        ],
        JSON_PATCH,
    )
    expect(status).toBeGreaterThanOrEqual(400)
    expect(await sent('GET', '/board?id=whole')).toEqual([
        200,
        { id: 'whole', count: 0 },
    ])
})

// 16.146 — an address whose `PATCH` is no value's takes no JSON Patch. THE REVERT: drop the 415 in
// `argsOf`; the array is read as its args.
test('a JSON Patch sent where none is taken is refused at 415 — 16.146', async () => {
    const [status] = await sent('PATCH', '/notes', [], JSON_PATCH)
    expect(status).toBe(415)
})

// 16.145 — A `QUERY` SAYS WHAT ITS BODY IS, as RFC 10008 has it. THE REVERT: drop `queryRefusal`; both are
// read as JSON and answer 200.
test('a QUERY naming no type is refused at 400, and one not JSON at 415 — 16.145', async () => {
    const asked = (headers: Record<string, string>): Promise<Response> =>
        fetch(`${served.base}/board`, {
            method: 'QUERY',
            headers,
            body: new TextEncoder().encode('{"id":"q"}'),
        })
    const untyped = await asked({})
    const text = await asked({ 'content-type': 'text/csv' })
    expect([untyped.status, text.status]).toEqual([400, 415])
    expect(text.headers.get('accept-query')).toBe('application/json')
    const read = await asked({ 'content-type': 'application/json' })
    expect(await read.json()).toEqual({ id: 'q', count: 0 })
})

// 20.28 — A VALUE'S `PATCH` IS PUBLISHED AS A JSON PATCH, its args the query's. THE REVERT: publish it as
// any mutation; the body reads `application/json`, an envelope no other tool writes.
test("a value's PATCH is published as a JSON Patch — 20.28", async () => {
    const { paths } = (await (
        await fetch(`${served.base}/__abide/openapi.json`)
    ).json()) as { paths: Record<string, Record<string, unknown>> }
    expect(paths['/board']?.patch).toMatchObject({
        parameters: [{ name: 'id', in: 'query', required: true }],
        requestBody: {
            content: {
                'application/json-patch+json': { schema: { type: 'array' } },
            },
        },
    })
})

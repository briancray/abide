// SECTION 20 AND 36.6 — THE SURFACES GENERATED OFF THE ROUTE TABLE, opened, over a served app (spawned,
// for `serve.test.ts`'s reason).

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { rpcFiles, serveApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const HANDLERS = `import { jsonSchema, log, memo, refuse, rpc } from '@abide/abide/server'

export const listInvoices = rpc(() => [{ id: 1 }], { description: 'Every invoice.' })

export const getInvoice = rpc(async ({ id }: { id: number }) => ({ id, total: id * 10 }), { args: jsonSchema({ type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] }), description: 'One invoice.' })

export const pay = rpc.POST(({ amount }: { amount: number }) => ({ paid: amount }), { description: 'Pay.' })

export const hidden = rpc(() => 'secret', { publish: { mcp: false, openapi: false } })

export const guarded = rpc.POST(() => 'never', { description: 'Refused by its rung.',
    middleware: [async () => refuse(401, 'no')],
})

export const shout = rpc.POST(({ text }: { text: string }) => {
    log(text)
})

export const playlist = rpc(async ({ id }: { id: string }) => new Response(\`#EXTM3U \${id}\`), {
    description: 'A playlist.',
})

export const stamped = rpc(() => ({ at: new Date(), count: 1 }), { description: 'When.' })

export const traced = rpc(
    () => (log.records.peek() ?? []).filter((record) => record.namespace === 'abide:mcp').map((record) => record.message),
    { publish: { mcp: false, openapi: false } },
)

export const tagged = rpc.POST(({ id }: { id: string }) => Response.json({ id }), { description: 'Back on.',
    publish: { mcp: true },
})

export const drawn = rpc(() => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }), {
    description: 'A picture.',
})

export const sketched = rpc(() => new Blob(['<svg/>'], { type: 'image/svg+xml' }), {
    description: 'A drawing a model is not shown.',
})

export const charted = rpc(
    () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }) as unknown as { total: number },
    { description: 'A chart typed as a total.' },
)
`

const STREAMS = `import { rpc } from '@abide/abide/server'

export const counted = rpc(async function* ({ to }: { to: number }) {
    for (let at = 1; at <= to; at += 1) yield { at }
}, { description: 'Counts.' })

export const bytes = rpc(async function* () {
    yield new Uint8Array([1])
}, { description: 'Bytes.' })

export const attach = rpc.POST(({ files, note }: { files: File[]; note: string }) => ({ held: files.length, note }), {
    description: 'Files.',
})

export const measure = rpc(({ text }: { text: string }) => ({ length: text.length }), { description: 'How long.' })
`

let base = ''
let stop = (): void => {}

beforeAll(async () => {
    ;({ base, stop } = await serveApp(
        {
            'index.abide': '<main>home</main>',
            ...rpcFiles('invoices', HANDLERS),
            ...rpcFiles('streams', STREAMS),
            'files/[[folder]]/listFiles.rpc.ts': `import { rpc } from '@abide/abide/server'

export default rpc(({ folder }: { folder?: string }) => [folder ?? '/'], {
    publish: { mcp: false },
})
`,
        },
        // 20.17's lines are `debug`, kept in `log.records` only once `DEBUG` opens them.
        { ...process.env, DEBUG: 'abide:mcp' },
    ))
})

afterAll(() => {
    stop()
    removeTemporaryModules()
})

async function mcp(
    method: string,
    params?: unknown,
): Promise<Record<string, unknown>> {
    const answer = await Bun.fetch(`${base}/__abide/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
    return (await answer.json()) as Record<string, unknown>
}

// 21.4 — THE GENERATED SURFACES ARE NEVER CACHED. THE REVERT: answer the surfaces table with
// `private, no-store`, or hand MCP's JSON-RPC back as its own `Response`; the header reads otherwise.
test('the OpenAPI document and an MCP answer are never cached — 21.4', async () => {
    const document = await Bun.fetch(`${base}/__abide/openapi.json`)
    expect(document.headers.get('cache-control')).toBe('no-store')
    await document.text()
    const answer = await Bun.fetch(`${base}/__abide/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    })
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(await answer.json()).toEqual({ jsonrpc: '2.0', id: 1, result: {} })
})

// 20.1, 20.3, 20.5, 20.10 — EVERY HANDLER BUT THE ONE WITHHELD, with its schema as it was declared.
// THE REVERT: skip the `publish` test in `surfaceOf`; `hidden` is published.
test('the OpenAPI document is derived from the route table — 20.1, 20.5, 20.10', async () => {
    const answer = await Bun.fetch(`${base}/__abide/openapi.json`)
    const document = (await answer.json()) as {
        openapi: string
        paths: Record<
            string,
            Record<string, { parameters?: unknown[]; description?: string }>
        >
    }
    expect(document.openapi).toBe('3.2.0')
    const paths = Object.keys(document.paths).sort()
    expect(paths).toEqual([
        '/files/{folder}/listFiles',
        '/invoices/charted',
        '/invoices/drawn',
        '/invoices/getInvoice',
        '/invoices/guarded',
        '/invoices/listInvoices',
        '/invoices/pay',
        '/invoices/playlist',
        '/invoices/shout',
        '/invoices/sketched',
        '/invoices/stamped',
        '/invoices/tagged',
        '/streams/attach',
        '/streams/bytes',
        '/streams/counted',
        '/streams/measure',
    ])
    const get = document.paths['/invoices/getInvoice']?.get
    expect(get?.description).toBe('One invoice.')
    expect(get?.parameters).toEqual([
        {
            name: 'id',
            in: 'query',
            required: true,
            schema: { type: 'integer' },
        },
    ])
})

// 20.5 — EVERY PATH PARAMETER IS DECLARED, an optional one as present and required, as OpenAPI has no
// other kind, and saying it may be left out. THE REVERT: drop the description from `openApi`'s path
// parameters; `folder` reads as a segment every address carries.
test('every path parameter is declared, an optional one as required — 20.5', async () => {
    const answer = await Bun.fetch(`${base}/__abide/openapi.json`)
    const document = (await answer.json()) as {
        paths: Record<string, Record<string, { parameters?: unknown[] }>>
    }
    expect(
        document.paths['/files/{folder}/listFiles']?.get?.parameters,
    ).toEqual([
        {
            name: 'folder',
            in: 'path',
            required: true,
            // 20.22 — what 30.34 has the segment take, naming no matcher.
            schema: { type: 'string', pattern: '^[^.]+$' },
            description: 'May be left out, with its segment.',
        },
    ])
})

// 20.8 — EVERY LISTED HANDLER IS A TOOL, a `GET` taking no args included: a client that only calls
// tools (a bridge's Claude Code among them) reaches every read. THE REVERT: list a `GET` taking no
// args as a resource; `get_invoices_listInvoices` is not a tool.
// 16.37 — AND ONE TYPED AS RETURNING A `Response` IS NEITHER unless its `publish` puts it back:
// `playlist` is withheld, `tagged` listed. THE REVERT: default `mcp` to true in `declaringMethod`;
// `invoices_playlist` is listed, ten tools rather than nine.
test('MCP lists every handler as a tool — 20.8', async () => {
    const init = (await mcp('initialize')).result as {
        capabilities: Record<string, unknown>
    }
    expect(Object.keys(init.capabilities)).toEqual(['tools'])
    const tools = (
        (await mcp('tools/list')).result as { tools: { name: string }[] }
    ).tools
    expect(tools.map((tool) => tool.name).sort()).toEqual(
        [
            'get_invoices_charted',
            'get_invoices_drawn',
            'get_invoices_getInvoice',
            'get_invoices_listInvoices',
            'post_invoices_guarded',
            'post_invoices_pay',
            'get_invoices_sketched',
            'get_invoices_stamped',
            'get_streams_bytes',
            'get_streams_counted',
            'get_streams_measure',
            'post_invoices_shout',
            'post_invoices_tagged',
        ].sort(),
    )
    const resources = (await mcp('resources/list')).error as { code: number }
    expect(resources.code).toBe(-32601)
})

// 20.9, 19.7 — A CALL IS A REQUEST THROUGH THE APP, so a rung refuses it as it would anyone, and the
// args arrive coerced as a browser's would.
test('an MCP call is answered through the app, refusals included — 20.9', async () => {
    const called = (
        await mcp('tools/call', {
            name: 'get_invoices_getInvoice',
            arguments: { id: 4 },
        })
    ).result as { content: { text: string }[]; isError: boolean }
    expect(called.isError).toBe(false)
    expect(JSON.parse(called.content[0]?.text as string)).toEqual({
        id: 4,
        total: 40,
    })

    const refused = (
        await mcp('tools/call', {
            name: 'post_invoices_guarded',
            arguments: {},
        })
    ).result as { isError: boolean }
    expect(refused.isError).toBe(true)

    const read = (
        await mcp('tools/call', { name: 'get_invoices_listInvoices' })
    ).result as { content: { text: string }[] }
    expect(JSON.parse(read.content[0]?.text as string)).toEqual([{ id: 1 }])
})

// 20.20 — AN IMAGE ANSWERED IS ONE IMAGE ITEM, base64 with its type, in place of its bytes read as
// text, and no structured content. THE REVERT: drop the image branch in `#called` and the call
// answers its PNG's bytes as a text item.
test('an MCP call answered with an image carries it as an image item — 20.20', async () => {
    const called = (await mcp('tools/call', { name: 'get_invoices_drawn' }))
        .result as {
        content: {
            type: string
            data?: string
            mimeType?: string
            text?: string
        }[]
        structuredContent?: unknown
        isError: boolean
    }
    expect(called.isError).toBe(false)
    expect(called.content).toEqual([
        { type: 'image', data: 'iVBORw==', mimeType: 'image/png' },
    ])
    expect(called.structuredContent).toBeUndefined()
})

// 20.20 — AN IMAGE OF A TYPE A MODEL IS NOT SHOWN IS ITS TEXT: an svg answers as a text item. THE
// REVERT: take any `image/*` as an image in `#called` and the call answers an image item no model takes.
test('an MCP call answered with an svg carries it as its text — 20.20', async () => {
    const called = (await mcp('tools/call', { name: 'get_invoices_sketched' }))
        .result as {
        content: { type: string; text?: string }[]
        isError: boolean
    }
    expect(called.isError).toBe(false)
    expect(called.content).toEqual([{ type: 'text', text: '<svg/>' }])
})

// 20.21 — A TOOL THAT DECLARES AN `outputSchema` AND ANSWERS AN IMAGE IS REFUSED, naming the tool and
// the type, rather than handing a client an image with no structured content. THE REVERT: drop the
// `structured(one)` branch in `#called` and the call answers `isError: false` with an image item.
test('a tool declaring a result schema that answers an image is refused — 20.21', async () => {
    const listed = (await mcp('tools/list')).result as {
        tools: { name: string; outputSchema?: { type?: string } }[]
    }
    expect(
        listed.tools.find((tool) => tool.name === 'get_invoices_charted')
            ?.outputSchema?.type,
    ).toBe('object')
    const called = (await mcp('tools/call', { name: 'get_invoices_charted' }))
        .result as {
        content: { type: string; text?: string }[]
        structuredContent?: unknown
        isError: boolean
    }
    expect(called.isError).toBe(true)
    expect(called.content).toEqual([
        {
            type: 'text',
            text: 'get_invoices_charted declares a result schema but answered an image, image/png.',
        },
    ])
    expect(called.structuredContent).toBeUndefined()
})

// 20.17 — EVERY TOOL CALL WRITES ONE LINE ON `abide:mcp`, naming the tool and its status, a refused
// call and a call to a tool not published included. THE REVERT: drop the `logCall` in `#called`
// and neither published call writes a line; drop the one before `mcpFailure` and the missing one
// writes none.
test('every tool call writes one debug line on abide:mcp — 20.17', async () => {
    await mcp('tools/call', { name: 'get_invoices_stamped' })
    await mcp('tools/call', { name: 'post_invoices_guarded', arguments: {} })
    await mcp('tools/call', { name: 'get_invoices_nowhere' })
    const lines = (await (
        await Bun.fetch(`${base}/invoices/traced`)
    ).json()) as string[]
    const calls = lines.filter(
        (line) =>
            line.startsWith('call get_invoices_stamped ') ||
            line.startsWith('call post_invoices_guarded '),
    )
    expect(calls.at(-2)).toMatch(/^call get_invoices_stamped 200 \d+\.\dms$/)
    expect(calls.at(-1)).toMatch(/^call post_invoices_guarded 401 \d+\.\dms$/)
    expect(lines).toContain('call get_invoices_nowhere 404 0.0ms')
})

// 16.13 — THE MCP ENDPOINT IS GATED ON `Origin` AS A MUTATION IS. A tool call runs its handler with
// the caller's cookies, and a `text/plain` POST crosses origins with no preflight, so another origin's
// page could otherwise run any published mutation as its reader. From the app's own origin the call
// is answered. THE REVERT: drop the gate in `answerMcp`; the cross-origin call is answered 200 and
// the mutation runs.
test('a cross-origin POST to the MCP endpoint is refused, and a same-origin one answered — 16.13', async () => {
    const payFrom = (origin: string): Promise<Response> =>
        Bun.fetch(`${base}/__abide/mcp`, {
            method: 'POST',
            headers: { 'content-type': 'text/plain', origin },
            body: JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                method: 'tools/call',
                params: { name: 'post_invoices_pay', arguments: { amount: 5 } },
            }),
        })
    const crossing = await payFrom('https://elsewhere.example')
    expect(crossing.status).toBe(403)
    const own = await payFrom(new URL(base).origin)
    expect(own.status).toBe(200)
    const called = ((await own.json()) as Record<string, unknown>).result as {
        content: { text: string }[]
        isError: boolean
    }
    expect(called.isError).toBe(false)
    expect(JSON.parse(called.content[0]?.text as string)).toEqual({ paid: 5 })
})

type Tool = {
    name: string
    annotations?: Record<string, boolean>
    outputSchema?: unknown
}

async function listedTools(): Promise<Map<string, Tool>> {
    const tools = ((await mcp('tools/list')).result as { tools: Tool[] }).tools
    const byName = new Map<string, Tool>()
    for (const tool of tools) byName.set(tool.name, tool)
    return byName
}

// 20.13 — A TOOL SAYS WHAT ITS METHOD PROMISES: a `GET` safe and idempotent, a `POST` a write that may
// destroy. THE REVERT: drop `annotations` from `McpSurface.list`; both read `undefined`.
test('a tool is annotated from its handler’s method — 20.13', async () => {
    const tools = await listedTools()
    expect(tools.get('get_invoices_getInvoice')?.annotations).toEqual({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
    })
    expect(tools.get('post_invoices_pay')?.annotations).toEqual({
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
    })
})

// 19.21, 19.22, 19.23, 20.14 — WHAT A HANDLER ANSWERS IS PUBLISHED AS ITS TYPE SAYS, and nothing is published
// where it says nothing true: no `additionalProperties: false` on an answer, a `Date` member left
// unconstrained, and no schema for a value that may be nothing or is a whole `Response`. THE REVERTS:
// drop `result` from `surfaceOf`, and `pay` publishes none; keep `additionalProperties: false` on an
// answer, and `pay`'s schema carries it; walk an instance's members, and `at` is an object
// with every method of `Date` required.
test('the OpenAPI document publishes what each handler answers — 19.21, 19.22, 19.23, 20.14', async () => {
    const answer = await Bun.fetch(`${base}/__abide/openapi.json`)
    const document = (await answer.json()) as {
        paths: Record<
            string,
            Record<
                string,
                {
                    responses: Record<
                        string,
                        { content?: Record<string, { schema?: unknown }> }
                    >
                }
            >
        >
    }
    const answered = (path: string, method: string): unknown =>
        document.paths[path]?.[method]?.responses['200']?.content?.[
            'application/json'
        ]?.schema
    expect(answered('/invoices/pay', 'post')).toEqual({
        type: 'object',
        properties: { paid: { type: 'number' } },
        required: ['paid'],
    })
    expect(answered('/invoices/listInvoices', 'get')).toEqual({
        type: 'array',
        items: {
            type: 'object',
            properties: { id: { type: 'number' } },
            required: ['id'],
        },
    })
    expect(answered('/invoices/stamped', 'get')).toEqual({
        type: 'object',
        properties: { at: {}, count: { type: 'number' } },
        required: ['at', 'count'],
    })
    // 19.23: `getInvoice`'s `args` is a `jsonSchema` with no type argument, which typed its value
    // `undefined` and published nothing.
    expect(answered('/invoices/getInvoice', 'get')).toEqual({
        type: 'object',
        properties: { id: { type: 'number' }, total: { type: 'number' } },
        required: ['id', 'total'],
    })
    expect(answered('/invoices/shout', 'post')).toBeUndefined()
    expect(answered('/invoices/playlist', 'post')).toBeUndefined()
})

// 20.15 — A TOOL ANSWERING AN OBJECT DECLARES ITS SHAPE AND ANSWERS IT STRUCTURED, the text kept beside
// it; one answering anything else declares none. THE REVERT: leave `structuredContent` out of
// `tools/call`; the call reads `undefined`.
test('a tool answering an object declares an output schema and answers structured content — 20.15, 20.16', async () => {
    const tools = await listedTools()
    expect(tools.get('post_invoices_pay')?.outputSchema).toEqual({
        type: 'object',
        properties: { paid: { type: 'number' } },
        required: ['paid'],
    })
    expect(tools.get('get_invoices_listInvoices')?.outputSchema).toBeUndefined()
    const called = (
        await mcp('tools/call', {
            name: 'post_invoices_pay',
            arguments: { amount: 4 },
        })
    ).result as {
        content: { text: string }[]
        structuredContent?: unknown
    }
    expect(called.structuredContent).toEqual({ paid: 4 })
    expect(JSON.parse(called.content[0]?.text as string)).toEqual({
        paid: 4,
    })
    const refused = (await mcp('tools/call', { name: 'post_invoices_guarded' }))
        .result as { structuredContent?: unknown }
    expect(refused.structuredContent).toBeUndefined()
})

// 19.37, 20.28 — A STREAM IS PUBLISHED BY ITS CHUNK, each framing beside it, and bytes as bytes. THE REVERT:
// publish `result` whatever streams; both read `application/json` with no schema.
test('a stream is published by its chunk, in each framing it answers — 19.37, 20.28', async () => {
    const paths = await publishedPaths()
    const chunk = {
        type: 'object',
        properties: { at: { type: 'number' } },
        required: ['at'],
    }
    expect(answeredBy(paths['/streams/counted']?.get)).toEqual({
        'application/jsonl': { itemSchema: chunk },
        'text/event-stream': {
            itemSchema: {
                type: 'object',
                required: ['data'],
                properties: {
                    data: {
                        type: 'string',
                        contentMediaType: 'application/json',
                        contentSchema: chunk,
                    },
                },
            },
        },
    })
    expect(answeredBy(paths['/streams/bytes']?.get)).toEqual({
        'application/octet-stream': {},
    })
})

// 20.28 — FILES ARE A FORM'S, and a read's args may be a `QUERY`'s body. THE REVERT: publish every body as
// JSON, and `attach` says a file is a string; drop the `query` operation, and it is undefined.
test('a handler taking files is published as a form, and a read with args as a QUERY too — 20.28', async () => {
    const paths = await publishedPaths()
    expect(paths['/streams/attach']?.post).toMatchObject({
        requestBody: {
            content: {
                'multipart/form-data': {
                    schema: {
                        properties: {
                            files: { type: 'array', items: {} },
                            note: { type: 'string' },
                        },
                    },
                },
            },
        },
    })
    const query = paths['/streams/measure']?.query
    expect(query).toMatchObject({
        operationId: 'query_streams_measure',
        requestBody: {
            content: {
                'application/json': {
                    schema: { properties: { text: { type: 'string' } } },
                },
            },
        },
    })
    expect(query).not.toHaveProperty('parameters')
    // One taking none has nothing to send in a body.
    expect(paths['/invoices/listInvoices']).not.toHaveProperty('query')
})

async function publishedPaths(): Promise<
    Record<string, Record<string, unknown>>
> {
    const answer = await Bun.fetch(`${base}/__abide/openapi.json`)
    return (
        (await answer.json()) as {
            paths: Record<string, Record<string, unknown>>
        }
    ).paths
}

function answeredBy(operation: unknown): unknown {
    return (operation as { responses: { '200': { content: unknown } } })
        .responses['200'].content
}

// 16.114, 20.9 — A TOOL'S LONG READ KEEPS ITS ARGS. THE REVERT: build `callOf`'s request with the tool's own
// method; it is a `GET` with a body, which the app does not read, and the call is refused for `text`.
test('a read tool called with args past what a URL holds is answered with them — 16.114, 20.9', async () => {
    const called = (
        await mcp('tools/call', {
            name: 'get_streams_measure',
            arguments: { text: 'x'.repeat(5000) },
        })
    ).result as { isError: boolean; structuredContent: unknown }
    expect(called.isError).toBe(false)
    expect(called.structuredContent).toEqual({ length: 5000 })
})

const META = {
    'io.modelcontextprotocol/protocolVersion': '2026-07-28',
    'io.modelcontextprotocol/clientCapabilities': {},
}

/** One request as MCP 2026-07-28 sends it, `headers` over the ones its body calls for. */
async function whole(
    method: string,
    params: Record<string, unknown> = {},
    headers: Record<string, string> = {},
): Promise<{ status: number; cached: string | null; reply: Reply }> {
    const answer = await Bun.fetch(`${base}/__abide/mcp`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            'mcp-protocol-version': '2026-07-28',
            'mcp-method': method,
            ...(typeof params.name === 'string'
                ? { 'mcp-name': params.name }
                : {}),
            ...headers,
        },
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method,
            params: { _meta: META, ...params },
        }),
    })
    return {
        status: answer.status,
        cached: answer.headers.get('cache-control'),
        reply: (await answer.json()) as Reply,
    }
}

type Reply = {
    result?: Record<string, unknown>
    error?: { code: number; message: string; data?: unknown }
}

// 20.25 — A REQUEST CARRYING ITS OWN VERSION NEEDS NO HANDSHAKE. THE REVERT: answer every request as
// `initialize`'s clients are; `server/discover` is no method and `resultType` is undefined.
test('MCP 2026-07-28 is answered with no handshake — 20.25, 21.4', async () => {
    const found = await whole('server/discover')
    expect(found.status).toBe(200)
    expect(found.cached).toBe('no-store')
    expect(found.reply.result).toMatchObject({
        resultType: 'complete',
        supportedVersions: ['2026-07-28'],
        capabilities: { tools: {} },
        cacheScope: 'private',
    })
    const tools = (await whole('tools/list')).reply.result?.tools as Tool[]
    // 20.15 — a list is a shape it may declare, which the version before could not.
    expect(
        tools.find((tool) => tool.name === 'get_invoices_listInvoices')
            ?.outputSchema,
    ).toMatchObject({ type: 'array' })
    const called = await whole('tools/call', {
        name: 'get_invoices_listInvoices',
        arguments: {},
    })
    expect(called.reply.result).toMatchObject({
        resultType: 'complete',
        structuredContent: [{ id: 1 }],
        isError: false,
    })
})

// 20.27 — THE HEADERS SAY WHAT THE BODY DOES, since what stands in front routes by them. THE REVERT: drop
// `requestRefusal`; each is answered 200, save the unknown method.
test('an MCP request whose headers and body differ is refused — 20.27', async () => {
    const codes = async (
        ...asked: Parameters<typeof whole>
    ): Promise<unknown> => {
        const { status, reply } = await whole(...asked)
        return [status, reply.error?.code]
    }
    const list = { name: 'get_invoices_listInvoices' }
    expect([
        await codes('tools/list', {}, { 'mcp-method': 'tools/call' }),
        await codes('tools/call', list, { 'mcp-name': 'another' }),
        await codes('tools/list', {}, { 'mcp-protocol-version': '2025-11-25' }),
        await codes('tools/list', { _meta: {} }),
        await codes('ping'),
    ]).toEqual([
        [400, -32020],
        [400, -32020],
        [400, -32020],
        [400, -32602],
        [404, -32601],
    ])
    // A name written in base64 is the name it holds.
    const encoded = `=?base64?${btoa(list.name)}?=`
    expect(
        (await whole('tools/call', list, { 'mcp-name': encoded })).status,
    ).toBe(200)
    const later = await whole(
        'tools/list',
        {
            _meta: {
                ...META,
                'io.modelcontextprotocol/protocolVersion': '2099-01-01',
            },
        },
        { 'mcp-protocol-version': '2099-01-01' },
    )
    expect([later.status, later.reply.error]).toEqual([
        400,
        {
            code: -32022,
            message: 'Unsupported protocol version',
            data: { supported: ['2026-07-28'], requested: '2099-01-01' },
        },
    ])
})

// 20.26 — A CLIENT OF THE HANDSHAKE IS ANSWERED THE VERSION IT ASKED FOR, or the newest that has one. THE
// REVERT: answer `MCP_PROTOCOL_VERSION`; each reads a version with no handshake to answer.
test('initialize answers a version that has a handshake — 20.26', async () => {
    const negotiated: unknown[] = []
    for (const protocolVersion of ['2025-06-18', '2025-11-25', '2026-07-28'])
        negotiated.push(
            (
                (await mcp('initialize', { protocolVersion })).result as {
                    protocolVersion: string
                }
            ).protocolVersion,
        )
    expect(negotiated).toEqual(['2025-06-18', '2025-11-25', '2025-11-25'])
})

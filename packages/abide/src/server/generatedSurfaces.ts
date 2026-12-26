// SECTION 20 — WHAT IS GENERATED OFF THE ROUTE TABLE: the OpenAPI document and the MCP endpoint. Each
// is derived from the handlers the app mounted (20.1) and none is authored beside them; each is open
// exactly where the route table lists a handler for it, and a closed one is a 404 (20.6, 36.6).
//
// THE SURFACES ANSWER INSIDE THE APP'S OWN MIDDLEWARE (20.7), because they are answered from the one
// request path everything under `/__abide` is — and a tool call is a request through it again (20.9).
//
// WHAT EACH SURFACE LISTS, AND AS WHAT, is `surfaceOf`'s — the command line's listing reads it too —
// and the MCP protocol is `McpSurface`'s alone, whoever frames it: this endpoint over http, or a
// provider that speaks MCP itself (`assistant`'s `forwardOf`).
//
// WHAT ONLY THE TYPE SAYS IS THE BUILD'S, arriving here on the mount: 16.37's default of `mcp` and
// `cli` to false for a handler returning a `Response`, and 20.10's type-derived
// schema (19.9) as `argsDocument`.

import { PATCHES } from '#shared/FACES.ts'
import { isFailed } from '#shared/Failed.ts'
import { formatAt } from '#shared/formatAt.ts'
import { essenceOf } from '#shared/framing.ts'
import { IMAGE_TYPES } from '#shared/IMAGE_TYPES.ts'
import { isRecord } from '#shared/isRecord.ts'
import { JSON_PATCH_TYPE } from '#shared/JSON_PATCH_TYPE.ts'
import type { JsonValue } from '#shared/JsonValue.ts'
import { namedLogger } from '#shared/log.ts'
import { mounted } from '#shared/mount.ts'
import { gateOf } from '#shared/reactive/argsContract.ts'
import { parseRoutePattern } from '#shared/routePattern.ts'
import { argsInURL, rpcRequest } from '#shared/rpcRequest.ts'

import { answered } from './answerFailure.ts'
import { bodyWithin } from './answerRpc.ts'
import { argsDocumentOf } from './argsContract.ts'
import type { ToolAnswer, ToolDefinition } from './assistant.ts'
import { appIdentity } from './config.ts'
import type { Presumed } from './createApp.ts'
import { crossingOrigin, crossingRefusal } from './crossingOrigin.ts'
import {
    MCP_HANDSHAKE_VERSIONS,
    MCP_PROTOCOL_VERSION,
} from './MCP_PROTOCOL_VERSION.ts'
import type { Mounted } from './mountHandlers.ts'
import { type Listed, surfaceOf } from './surfaceOf.ts'

const OPENAPI_LOG = namedLogger('abide:openapi')
const MCP_LOG = namedLogger('abide:mcp')

// What OpenAPI adds to a listing: whether the handler gates its args, so a gate with no JSON Schema
// to publish is said aloud rather than published as nothing (20.10), and the `GET` whose value it
// patches, where a JSON Patch is what it is sent (16.115).
type Published = Listed & {
    gated: boolean
    patches: Mounted['handler'] | undefined
}

/** Every handler `surface` lists (`surfaceOf`). */
function listed(
    handlers: Map<string, Mounted>,
    surface: 'openapi' | 'mcp',
): Published[] {
    const found: Published[] = []
    for (const mounted of handlers.values()) {
        const one = surfaceOf(mounted, surface)
        if (one === undefined) {
            if (surface === 'mcp') MCP_LOG.debug('withheld', mounted.address)
            continue
        }
        found.push({
            ...one,
            gated: gateOf(mounted.handler) !== undefined,
            patches: (
                mounted.handler as {
                    [PATCHES]?: Mounted['handler'] | undefined
                }
            )[PATCHES],
        })
    }
    return found
}

/**
 * A refusal's shape in the OpenAPI document: RFC 9457's members, and `data` as abide's extension.
 *
 * 15.21 — `type` is the refusal's name as a `tag:` URI, or `about:blank` for an undeclared one.
 */
const PROBLEM_SCHEMA = {
    type: 'object',
    required: ['type', 'title', 'status', 'detail'],
    properties: {
        type: { type: 'string', format: 'uri' },
        title: { type: 'string' },
        status: { type: 'integer' },
        detail: { type: 'string' },
        data: {},
    },
}

type ArgsSchema = {
    properties?: Record<string, unknown> | undefined
    required?: string[] | undefined
}

/** `schema` without the members the path carries, or `schema` itself where it carries none. */
function withoutMembers(schema: ArgsSchema, names: Set<string>): ArgsSchema {
    if (names.size === 0 || schema.properties === undefined) return schema
    const properties: Record<string, unknown> = {}
    for (const name in schema.properties)
        if (!names.has(name)) properties[name] = schema.properties[name]
    const required: string[] = []
    for (const name of schema.required ?? [])
        if (!names.has(name)) required.push(name)
    return { ...schema, properties, required }
}

/**
 * What a handler's 200 carries: its value's schema where its type says one (20.14), or each chunk's where it
 * streams (20.28).
 */
function answeredContent(each: Published): Record<string, unknown> {
    if (!each.streams)
        return {
            'application/json':
                each.result === undefined ? {} : { schema: each.result },
        }
    const { chunk } = each
    // 16.46 — a stream of binary chunks is bytes, and has no other framing.
    if ((chunk as { format?: unknown } | undefined)?.format === 'binary')
        return { 'application/octet-stream': {} }
    return {
        'application/jsonl': { itemSchema: chunk ?? {} },
        // 16.45 — an event's `data` is a chunk as JSON.
        'text/event-stream': {
            itemSchema: {
                type: 'object',
                required: ['data'],
                properties: {
                    data: {
                        type: 'string',
                        contentMediaType: 'application/json',
                        contentSchema: chunk ?? {},
                    },
                },
            },
        },
    }
}

/**
 * What a mutation's body is sent as: JSON, or a form where its args hold a file, which JSON does not
 * carry (20.28).
 */
function sentContent(schema: ArgsSchema): Record<string, unknown> {
    if (formatAt(schema as JsonValue, 'binary') === undefined)
        return { 'application/json': { schema } }
    const properties: Record<string, unknown> = {}
    for (const name in schema.properties) {
        const member = schema.properties[name] as { items?: unknown }
        // A file is a part of its own bytes, which OpenAPI writes as a schema saying nothing of it.
        properties[name] = isFile(member)
            ? {}
            : isFile(member.items)
              ? { ...member, items: {} }
              : member
    }
    return { 'multipart/form-data': { schema: { ...schema, properties } } }
}

/** Whether `schema` is 19.33's, a file. */
function isFile(schema: unknown): boolean {
    return isRecord(schema) && schema.format === 'binary'
}

/** The OpenAPI 3.2 document, each handler's `JsonSchema` published as it stands. 20.5. */
function openApiOf(handlers: Map<string, Mounted>): {
    openapi: string
    info: { title: string; version: string }
    paths: Record<string, Record<string, unknown>>
} {
    const paths: Record<string, Record<string, unknown>> = {}
    for (const each of listed(handlers, 'openapi')) {
        const operation: Record<string, unknown> = {
            operationId: each.name,
            responses: {
                '200': {
                    description: 'The value.',
                    content: answeredContent(each),
                },
                '204': { description: 'Nothing to say.' },
                default: {
                    description: 'A refusal, as Problem Details (RFC 9457).',
                    content: {
                        'application/problem+json': { schema: PROBLEM_SCHEMA },
                    },
                },
            },
        }
        if (each.description !== undefined)
            operation.description = each.description
        if (each.gated && each.schema === undefined)
            OPENAPI_LOG.warning(
                `${each.address} has no JSON Schema to publish for its args.`,
            )
        // 16.65 — a route's parameters are the path's, whatever the method, published with or
        // without a schema to type them. OpenAPI has no optional path parameter, so an optional or
        // rest segment is published present and says it may be left out (30.4, 30.5).
        // 20.28 — a value's `PATCH` is its `GET`'s args where they would stand in a URL, and the patch its body.
        const schema = (
            each.patches === undefined
                ? each.schema
                : argsDocumentOf(each.patches)
        ) as ArgsSchema | undefined
        const inPath = new Set<string>()
        const parameters: unknown[] = []
        // OpenAPI spells a parameter `{id}` where a route spells it `[id]`, and names no matcher.
        let path = ''
        for (const segment of parseRoutePattern(each.address, each.matchers)) {
            if (segment.kind === 'static') {
                path += `/${segment.name}`
                continue
            }
            path += `/{${segment.name}}`
            inPath.add(segment.name)
            const declared = schema?.properties?.[segment.name] ?? {
                type: 'string',
            }
            // 20.22 — and what the segment takes, save a rest's: its value is the parts joined,
            // which one part's pattern does not describe.
            const parameter: Record<string, unknown> = {
                name: segment.name,
                in: 'path',
                required: true,
                schema:
                    segment.kind === 'rest'
                        ? declared
                        : patterned(declared, segment.accepts.source),
            }
            if (segment.kind === 'optional')
                parameter.description = 'May be left out, with its segment.'
            else if (segment.kind === 'rest')
                parameter.description =
                    'The rest of the path, any number of segments, and may be left out with its segment.'
            parameters.push(parameter)
        }
        const queried =
            schema !== undefined &&
            (each.patches !== undefined || argsInURL(each.method))
        if (queried) {
            const properties = schema.properties ?? {}
            const required = new Set(schema.required ?? [])
            for (const [name, member] of Object.entries(properties))
                if (!inPath.has(name))
                    parameters.push({
                        name,
                        in: 'query',
                        required: required.has(name),
                        schema: member,
                    })
        }
        if (parameters.length > 0) operation.parameters = parameters
        const sent =
            schema === undefined ? undefined : withoutMembers(schema, inPath)
        if (each.patches !== undefined)
            operation.requestBody = {
                required: true,
                content: {
                    [JSON_PATCH_TYPE]: {
                        schema: (each.schema as ArgsSchema | undefined)
                            ?.properties?.ops ?? { type: 'array' },
                    },
                },
            }
        else if (sent !== undefined && !queried)
            operation.requestBody = {
                required: true,
                content: sentContent(sent),
            }
        if (path === '') path = '/'
        const operations = (paths[path] ??= {})
        operations[each.method.toLowerCase()] = operation
        // 16.114, 20.28 — a `GET` with args past its path takes them in a `QUERY`'s body as well.
        if (each.method === 'GET' && parameters.length > inPath.size) {
            const { parameters: _, ...asked } = operation
            operations.query = {
                ...asked,
                operationId: each.name.replace(/^get_/, 'query_'),
                ...(inPath.size === 0
                    ? {}
                    : { parameters: parameters.slice(0, inPath.size) }),
                requestBody: {
                    required: true,
                    content: { 'application/json': { schema: sent } },
                },
            }
        }
    }
    const { name, version } = appIdentity()
    return {
        openapi: '3.2.0',
        info: { title: name, version },
        paths,
    }
}

/**
 * 20.4 — DERIVED FROM THE ROUTE TABLE, AND KEPT WHILE IT STANDS: the table is fixed for the life of
 * the app, so the document is built once and served thereafter, and an app that never asks for it
 * never builds it.
 */
const DOCUMENTS = new WeakMap<
    Map<string, Mounted>,
    ReturnType<typeof openApiOf>
>()

/** The OpenAPI document over the route table, or `undefined` where it lists no handler. 20.6. */
export function openApi(
    handlers: Map<string, Mounted>,
): ReturnType<typeof openApiOf> | undefined {
    let document = DOCUMENTS.get(handlers)
    if (document === undefined) {
        document = openApiOf(handlers)
        DOCUMENTS.set(handlers, document)
    }
    return Object.keys(document.paths).length > 0 ? document : undefined
}

type JsonRpc = {
    jsonrpc: '2.0'
    id?: number | string | null | undefined
    method: string
    params?: Record<string, unknown> | undefined
}

/** An MCP request answered as JSON-RPC's `result` or `error`, without the envelope. */
export type McpReply =
    | { result: unknown; error?: undefined }
    | {
          result?: undefined
          error: { code: number; message: string; data?: unknown }
      }

/** JSON-RPC's `error`. */
export function mcpFailure(code: number, message: string): McpReply {
    return { error: { code, message } }
}

/**
 * The app's MCP surface: what it publishes off the route table, and the protocol answered over it.
 *
 * ONE PER APP, held by every scope that app answers (`AnsweringApp`), so the endpoint, a `Toolbox`
 * and a bridge's agent all answer from it in process — the JSON-RPC envelope is only the
 * endpoint's to frame. A call is still a request through the app's own `fetch`, so its rungs run
 * and refuse as they would for anyone (20.9), and in the app it was made to (42.12).
 */
export class McpSurface {
    // Every handler the MCP surface lists, each a tool — a read as much as a mutation. 20.8. Built
    // once: the route table is fixed for the life of the app (20.4).
    readonly #published: Published[]
    readonly #answer: (
        request: Request,
        presumed?: Presumed,
    ) => Promise<Response>

    constructor(
        handlers: Map<string, Mounted>,
        answer: (request: Request, presumed?: Presumed) => Promise<Response>,
    ) {
        this.#published = listed(handlers, 'mcp')
        // 20.19 — a tool's arguments are an object, so args that can never be one are no tool.
        for (const tool of this.#published) {
            if (toolInput(tool.schema) === undefined)
                throw new Error(
                    `abide: ${tool.name}'s args can never be an object, which is all an MCP tool is called with — give it object args, or \`publish: { mcp: false }\`. RULEBOOK 20.19.`,
                )
        }
        this.#answer = answer
    }

    /** Whether the route table publishes any handler to it. 20.6. */
    get opened(): boolean {
        return this.#published.length > 0
    }

    /**
     * Every tool it lists. 20.8 — `any` declares the shape of a value that is no object too, which
     * MCP's structured content may be from 2026-07-28 (20.15).
     */
    list(any = false): ToolDefinition[] {
        const listing: ToolDefinition[] = []
        for (const tool of this.#published) {
            if (tool.description === undefined)
                MCP_LOG.warning(
                    `${tool.name} is published with no description.`,
                )
            listing.push({
                name: tool.name,
                description: tool.description ?? '',
                inputSchema: toolInput(
                    withPathPatterns(tool.schema, tool.address, tool.matchers),
                ),
                // 20.13 — what the method promises: a `GET` is safe, and a `GET`, a `PUT` and a
                // `DELETE` idempotent. Any other write may destroy, and nothing says it does not.
                annotations: {
                    readOnlyHint: tool.method === 'GET',
                    destructiveHint: tool.method !== 'GET',
                    idempotentHint:
                        tool.method === 'GET' ||
                        tool.method === 'PUT' ||
                        tool.method === 'DELETE',
                },
                outputSchema: structured(tool, any) ? tool.result : undefined,
            })
        }
        return listing
    }

    /**
     * What calling the tool `name` as `asker` answered, a refusal or a missing tool a failed one —
     * answered as `presumed` where given, over what the asker's cookies say (44.7).
     */
    call(
        name: string,
        args: unknown,
        asker: Request,
        presumed?: Presumed,
    ): Promise<ToolAnswer> {
        const tool = this.tool(name)
        if (tool === undefined) {
            logCall(String(name), 404, undefined)
            return Promise.resolve({
                content: [{ type: 'text', text: `No tool named ${name}.` }],
                isError: true,
            })
        }
        return this.#called(
            tool,
            args as Record<string, unknown>,
            asker,
            presumed,
            false,
        )
    }

    /** The tool it lists as `name`, or `undefined` where it lists none. */
    tool(name: unknown): Listed | undefined {
        return this.#published.find((one) => one.name === name)
    }

    async #called(
        one: Listed,
        args: Record<string, unknown> | undefined,
        asker: Request,
        presumed: Presumed | undefined,
        any: boolean,
    ): Promise<ToolAnswer> {
        // 28.7 — a closed namespace does not pay for the line it would have written.
        const started = MCP_LOG.enabled() ? performance.now() : undefined
        let answer: Response
        try {
            answer = await this.#answer(callOf(asker, one, args), presumed)
        } catch (thrown) {
            // 15.8 — a path parameter no address carries, refused as the wire's 422 is (`rpcRequest`).
            if (!isFailed(thrown)) {
                logCall(one.name, 500, started)
                throw thrown
            }
            answer = answered(thrown)
        }
        const mimeType = essenceOf(answer.headers.get('content-type'))
        if (answer.status < 400 && mimeType.startsWith('image/')) {
            // 20.21 — a tool that promised a value and answered a picture has no structured content
            // to carry: its handler's type is wrong, and the call says so where it happened.
            if (structured(one, any)) {
                await answer.body?.cancel()
                logCall(one.name, 500, started)
                return {
                    content: [
                        {
                            type: 'text',
                            text: `${one.name} declares a result schema but answered an image, ${mimeType}.`,
                        },
                    ],
                    isError: true,
                }
            }
            // 20.20 — AN IMAGE A MODEL IS SHOWN IS THE IMAGE, handed on as one rather than its bytes
            // read as text, so a model looks at what a handler drew. Any other (an svg) is its text.
            if (IMAGE_TYPES.has(mimeType)) {
                const data = (await answer.bytes()).toBase64()
                logCall(one.name, answer.status, started)
                return {
                    content: [{ type: 'image', data, mimeType }],
                    isError: false,
                }
            }
        }
        // The body is the call's too: a handler that streams has only begun when its head arrives.
        const text = await answer.text()
        logCall(one.name, answer.status, started)
        return {
            content: [{ type: 'text', text }],
            isError: answer.status >= 400,
        }
    }

    /** One MCP request, made as `asker` — and as `presumed` where given (44.7) — as JSON-RPC's `result` or `error`. */
    async answer(
        method: string,
        params: Record<string, unknown> | undefined,
        asker: Request,
        presumed?: Presumed,
        any = false,
    ): Promise<McpReply> {
        switch (method) {
            case 'initialize': {
                // 20.26 — the version asked for where it is one of them, and the newest otherwise.
                const asked = params?.protocolVersion as string
                return {
                    result: {
                        protocolVersion: MCP_HANDSHAKE_VERSIONS.includes(asked)
                            ? asked
                            : MCP_HANDSHAKE_VERSIONS[0],
                        capabilities: { tools: {} },
                        serverInfo: appIdentity(),
                    },
                }
            }
            case 'ping':
                return { result: {} }
            case 'tools/list':
                return { result: { tools: this.list(any) } }
            case 'tools/call': {
                const tool = this.tool(params?.name)
                if (tool === undefined) {
                    logCall(String(params?.name), 404, undefined)
                    return mcpFailure(
                        -32602,
                        `No tool named ${String(params?.name)}.`,
                    )
                }
                const { content, isError } = await this.#called(
                    tool,
                    params?.arguments as Record<string, unknown> | undefined,
                    asker,
                    presumed,
                    any,
                )
                const [piece] = content
                const shaped =
                    !isError && structured(tool, any) && piece?.type === 'text'
                return {
                    result: {
                        // 20.20 — a `ToolAnswer`'s pieces are already MCP content items.
                        content,
                        // 20.15 — the same value as structured content, where the tool declares
                        // its shape; a refusal is not that value. A tool declaring one answers no
                        // image (20.21), so its one piece is its text.
                        structuredContent: shaped
                            ? JSON.parse(piece.text)
                            : undefined,
                        isError,
                    },
                }
            }
            default:
                return mcpFailure(-32601, `No method ${method}.`)
        }
    }
}

// 20.17 — ONE LINE PER CALL, whoever framed it: this endpoint or a provider's `Toolbox`, and a call
// to a tool that is not published (404) or whose answer threw (500) included. `started` is unset
// where nothing ran, or where the namespace is closed (28.7).
function logCall(
    name: string,
    status: number,
    started: number | undefined,
): void {
    if (!MCP_LOG.enabled()) return
    MCP_LOG.debug(
        'call',
        name,
        status,
        `${started === undefined ? '0.0' : (performance.now() - started).toFixed(1)}ms`,
    )
}

/** `declared` constrained to `pattern` too: beside a pattern it declares itself, not over it. */
function patterned(declared: unknown, pattern: string): unknown {
    if (declared === null || typeof declared !== 'object') return { pattern }
    return 'pattern' in declared
        ? { allOf: [declared, { pattern }] }
        : { ...declared, pattern }
}

/**
 * 20.22 — `schema` with each route parameter it declares constrained to what its segment takes, a
 * rest's on each of its items; `schema` itself where the route has no parameter it declares.
 */
function withPathPatterns(
    schema: unknown,
    address: string,
    matchers: Record<string, string>,
): unknown {
    if (schema === null || typeof schema !== 'object') return schema
    const properties = (
        schema as { properties?: Record<string, unknown> | undefined }
    ).properties
    if (properties === undefined) return schema
    const constrained: Record<string, unknown> = { ...properties }
    let changed = false
    for (const segment of parseRoutePattern(address, matchers)) {
        if (segment.kind === 'static') continue
        const declared = properties[segment.name]
        if (declared === undefined) continue
        const pattern = segment.accepts.source
        constrained[segment.name] =
            segment.kind === 'rest' &&
            declared !== null &&
            typeof declared === 'object' &&
            'items' in declared
                ? {
                      ...declared,
                      items: patterned(
                          (declared as { items: unknown }).items,
                          pattern,
                      ),
                  }
                : segment.kind === 'rest'
                  ? declared
                  : patterned(declared, pattern)
        changed = true
    }
    return changed ? { ...schema, properties: constrained } : schema
}

/**
 * `schema` as a tool's `inputSchema`, its top-level `type` `object` whatever it declared there, or
 * `undefined` where no value it admits is an object. 20.18, 20.19.
 */
function toolInput(schema: unknown): object | undefined {
    if (schema === undefined || schema === true) return { type: 'object' }
    if (!admitsObject(schema)) return undefined
    return { ...(schema as object), type: 'object' }
}

/** Whether a JSON Schema admits some object — its `type`, and each of `anyOf`, `oneOf` and `allOf`. */
function admitsObject(schema: unknown): boolean {
    if (schema === true) return true
    if (schema === null || typeof schema !== 'object') return false
    const { type, anyOf, oneOf, allOf } = schema as Record<string, unknown>
    if (
        type !== undefined &&
        type !== 'object' &&
        !(Array.isArray(type) && type.includes('object'))
    )
        return false
    if (Array.isArray(anyOf) && !anyOf.some(admitsObject)) return false
    if (Array.isArray(oneOf) && !oneOf.some(admitsObject)) return false
    return !Array.isArray(allOf) || allOf.every(admitsObject)
}

/**
 * Whether a tool declares an `outputSchema`: a result schema that is an object, which is all MCP's
 * structured content could be before 2026-07-28, or, given `any`, any it has. 20.15.
 */
function structured(tool: Listed, any = false): boolean {
    return any
        ? tool.result !== undefined
        : (tool.result as { type?: unknown } | undefined)?.type === 'object'
}

/**
 * Answers one MCP JSON-RPC request over `surface`, or `undefined` where it publishes nothing.
 *
 * 20.8 — THE STREAMABLE-HTTP MCP ENDPOINT, answering JSON-RPC over `POST`, as the request's own
 * caller: every handler it lists is a tool, a read as much as a mutation.
 */
export async function answerMcp(
    surface: McpSurface,
    request: Request,
): Promise<unknown> {
    if (!surface.opened) return undefined
    if (request.method !== 'POST')
        return new Response(null, { status: 405, headers: { allow: 'POST' } })
    // 20.11, 16.13 — A POST FROM ANOTHER ORIGIN IS REFUSED, as a mutation's is: a tool call runs a handler
    // with the caller's own cookies, and a `text/plain` body is sent cross-origin with no preflight.
    const crossing = crossingOrigin(request.headers.get('origin'), request.url)
    if (crossing !== null) return answered(crossingRefusal(crossing, 'POST'))
    // 16.78 — under the environment's body ceiling, as a handler's body is.
    const body = await bodyWithin(request, undefined)
    if (isFailed(body)) return answered(body)
    let message: JsonRpc
    try {
        message = (await body.json()) as JsonRpc
    } catch {
        return {
            jsonrpc: '2.0',
            id: null,
            ...mcpFailure(-32700, 'Parse error'),
        }
    }
    // A notification is acknowledged and answered with nothing.
    if (message.id === undefined) return new Response(null, { status: 202 })
    const named = request.headers.get(VERSION_HEADER)
    // 20.25 — A REQUEST CARRYING ITS OWN VERSION is answered by it alone; 20.26 — one without is a client
    // that opened with `initialize`, which names the version it was answered in the header, or none.
    if (
        metaOf(message)[META_VERSION] !== undefined ||
        (named !== null && !MCP_HANDSHAKE_VERSIONS.includes(named))
    )
        return answerWhole(surface, message, request)
    const reply = await surface.answer(message.method, message.params, request)
    return { jsonrpc: '2.0', id: message.id, ...reply }
}

const VERSION_HEADER = 'mcp-protocol-version'
const META_VERSION = 'io.modelcontextprotocol/protocolVersion'
const META_CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities'
const META_SERVER = 'io.modelcontextprotocol/serverInfo'

// MCP 2026-07-28's own error codes.
const HEADER_MISMATCH = -32020
const UNSUPPORTED_VERSION = -32022

/**
 * How long a client may keep the list of tools: the route table stands for the app's life, so what this
 * bounds is how long one goes on with the tools of the release before.
 */
const LISTED_MILLISECONDS = 60_000

function metaOf(message: JsonRpc): Record<string, unknown> {
    const meta = message.params?._meta
    return isRecord(meta) ? meta : {}
}

/**
 * One MCP request answered by the version it carries, as 2026-07-28 has it: no session, no handshake, and
 * its headers held to its body, since what stands in front routes by them. 20.25, 20.27.
 */
async function answerWhole(
    surface: McpSurface,
    message: JsonRpc,
    request: Request,
): Promise<Response> {
    const { id, method, params } = message
    const refused = requestRefusal(message, request.headers)
    if (refused !== undefined) return replied(id, refused, 400)
    let reply: McpReply
    if (method === 'server/discover')
        reply = {
            result: {
                supportedVersions: [MCP_PROTOCOL_VERSION],
                capabilities: { tools: {} },
                _meta: { [META_SERVER]: appIdentity() },
            },
        }
    else if (method === 'tools/list' || method === 'tools/call')
        reply = await surface.answer(method, params, request, undefined, true)
    else return replied(id, mcpFailure(-32601, `No method ${method}.`), 404)
    if (reply.error !== undefined) return replied(id, reply, 200)
    const answer: McpReply = {
        result: {
            resultType: 'complete',
            ...(reply.result as object),
            // PRIVATE: who may read the list is the app's middleware to say (20.7).
            ...(method === 'tools/call'
                ? {}
                : { ttlMs: LISTED_MILLISECONDS, cacheScope: 'private' }),
        },
    }
    return replied(id, answer, 200)
}

/** `reply` as the JSON-RPC answer to `id`, which no cache keeps (21.4). */
function replied(id: JsonRpc['id'], reply: McpReply, status: number): Response {
    return Response.json(
        { jsonrpc: '2.0', id, ...reply },
        { status, headers: { 'cache-control': 'no-store' } },
    )
}

/** What a request is refused with where it says too little of itself, or its headers say otherwise. 20.27. */
function requestRefusal(
    message: JsonRpc,
    headers: Headers,
): McpReply | undefined {
    const meta = metaOf(message)
    const version = meta[META_VERSION]
    if (typeof version !== 'string' || !isRecord(meta[META_CAPABILITIES]))
        return mcpFailure(
            -32602,
            `A request carries \`${META_VERSION}\` and \`${META_CAPABILITIES}\` in its \`_meta\`.`,
        )
    if (headers.get(VERSION_HEADER) !== version)
        return mismatched('MCP-Protocol-Version', META_VERSION)
    if (version !== MCP_PROTOCOL_VERSION)
        return {
            error: {
                code: UNSUPPORTED_VERSION,
                message: 'Unsupported protocol version',
                data: { supported: [MCP_PROTOCOL_VERSION], requested: version },
            },
        }
    if (headerText(headers.get('mcp-method')) !== message.method)
        return mismatched('Mcp-Method', 'method')
    if (
        message.method === 'tools/call' &&
        headerText(headers.get('mcp-name')) !== message.params?.name
    )
        return mismatched('Mcp-Name', 'params.name')
    return undefined
}

function mismatched(header: string, member: string): McpReply {
    return mcpFailure(
        HEADER_MISMATCH,
        `The \`${header}\` header is not the request's \`${member}\`.`,
    )
}

/** A header's value, out of the `=?base64?…?=` MCP writes text a header cannot carry in. */
function headerText(value: string | null): string | undefined {
    if (value === null) return undefined
    const encoded = /^=\?base64\?(.*)\?=$/.exec(value)?.[1]
    if (encoded === undefined) return value
    try {
        return new TextDecoder().decode(Uint8Array.fromBase64(encoded))
    } catch {
        return undefined
    }
}

/**
 * The call a tool is, as the request a browser would make.
 *
 * The caller's own headers are carried, so a rung reading them decides as it would for that caller.
 */
function callOf(
    asked: Request,
    handler: Listed,
    args: Record<string, unknown> | undefined,
): Request {
    const method = handler.method
    const call = rpcRequest(
        method,
        handler.address,
        argsInURL(method) ? args : (args ?? {}),
    )
    const headers = new Headers(asked.headers)
    headers.delete('content-length')
    // 38.68 — the answer is read here rather than sent on, and nothing in process decodes it.
    headers.delete('accept-encoding')
    if (typeof call.body === 'string')
        headers.set('content-type', 'application/json')
    // 16.10 — under the mount, as `rpc.url` is: the app takes the mount off what it is asked, and a
    // route whose first segment is the mount's name would lose that segment instead.
    // 16.114 — sent as the call says it is, which is a `QUERY` where a read's args outgrew its URL.
    return new Request(new URL(mounted(call.url), asked.url), {
        method: call.init.method as string,
        headers,
        body: call.body ?? null,
    })
}

// AN MCP SERVER OF THIS MACHINE, SPOKEN TO BY THE BRIDGE ITSELF: started as Claude Code would start it,
// initialized, and called until it is closed — for one call (44.95), or for a connection's (44.108).

import type { ToolAnswer } from '@abide/abide/server'

import { messageOf } from './messageOf.ts'
import { readLines } from './readLines.ts'
import { scratchDirectory } from './scratchDirectory.ts'
import { SentCall } from './SentCall.ts'
import type { ListedTool } from './siteServer.ts'
import { tailOf } from './tailOf.ts'

// The version the bridge PROPOSES as a client to a visitor's MCP server — not abide's
// `MCP_PROTOCOL_VERSION`, the one abide serves, so the two move independently.
const PROTOCOL_VERSION = '2025-06-18'
/** How long a `headersHelper` has to write its headers, as Claude Code gives one. */
const HEADERS_HELPER_MILLISECONDS = 10_000

/** A server as an MCP config's `mcpServers` holds it: a command run over stdio, or an http address. */
type ServerConfiguration = {
    type?: string
    command?: string
    args?: string[]
    env?: Record<string, string>
    url?: string
    headers?: Record<string, string>
    /** A shell command writing a JSON object of headers, run as the server is opened, over `headers`. */
    headersHelper?: string
}

type RpcMessage = {
    id?: number | string
    method?: string
    result?: unknown
    error?: { message?: string }
}

/** A message an http server answered with a status that says it read none of it. 44.107. */
class UnreadMessage extends Error {}

/** One server's wire: a request it answers, a notification it is sent, and the end of it. */
type Wire = {
    send(message: Message, signal: AbortSignal): Promise<RpcMessage | undefined>
    /** Why nothing sent here is answered again, once that is so. */
    lost(): string | undefined
    close(): Promise<void>
}

type Message = { id?: number; method: string; params?: unknown }

/** An MCP server started and initialized, until it is closed, its `life` aborts or it is lost. */
export type OpenServer = {
    /** What `tool` answered `input`, its call cancelled where `signal` aborts. Throws a `SentCall` where it may have run unanswered. */
    call(tool: string, input: unknown, signal: AbortSignal): Promise<ToolAnswer>
    /** Every tool it lists. */
    list(signal: AbortSignal): Promise<ListedTool[]>
    lost: Wire['lost']
    close: Wire['close']
}

/** `sent`, or a throw the moment `signal` aborts. */
export async function within<Value>(
    sent: Promise<Value>,
    signal: AbortSignal,
): Promise<Value> {
    let stop = (): void => {}
    const aborted = new Promise<never>((_, reject) => {
        stop = () => reject(new Error('The call was ended.'))
        signal.addEventListener('abort', stop)
        if (signal.aborted) stop()
    })
    try {
        return await Promise.race([sent, aborted])
    } finally {
        signal.removeEventListener('abort', stop)
    }
}

/**
 * The server named `name`, started as `configured` says and initialized, for as long as `life` runs.
 *
 * Throws where it cannot be started or reached, or fails the protocol. `life` aborting ends its
 * process and removes its directory before the abort returns: a process exiting awaits nothing (44.30).
 */
export async function openServer(
    name: string,
    configured: unknown,
    life: AbortSignal,
): Promise<OpenServer> {
    const configuration = configured as ServerConfiguration
    const type =
        configuration.type ??
        (configuration.command === undefined ? undefined : 'stdio')
    let wire: Wire
    if (type === 'stdio' && configuration.command !== undefined)
        wire = await stdioWire(name, configuration, life)
    else if (type === 'http' && configuration.url !== undefined)
        wire = await httpWire(name, configuration.url, configuration, life)
    else
        throw new Error(
            `The ${name} MCP server is reached over ${type ?? 'nothing this bridge knows'}, and a call reaches a server over stdio or http.`,
        )
    try {
        const opened = await wire.send(
            {
                id: 1,
                method: 'initialize',
                params: {
                    protocolVersion: PROTOCOL_VERSION,
                    capabilities: {},
                    clientInfo: { name: 'abide-bridge', version: '1' },
                },
            },
            life,
        )
        if (opened?.error !== undefined)
            throw new Error(
                `The ${name} MCP server refused to start a session: ${opened.error.message}`,
            )
        await wire.send({ method: 'notifications/initialized' }, life)
    } catch (thrown) {
        await wire.close()
        throw thrown
    }
    // An id is used once, so a reply landing after its call was ended answers no other.
    let asked = 1
    return {
        async call(tool, input, signal) {
            const id = ++asked
            const message = {
                id,
                method: 'tools/call',
                params: { name: tool, arguments: input ?? {} },
            }
            if (signal.aborted) throw new Error('The call was ended.')
            let called: RpcMessage | undefined
            try {
                called = await wire.send(message, signal)
            } catch (thrown) {
                // 44.110 — the call alone is ended: the server is told, and the rest go on.
                if (signal.aborted && !life.aborted)
                    void wire
                        .send(
                            {
                                method: 'notifications/cancelled',
                                params: { requestId: id },
                            },
                            life,
                        )
                        .catch(() => {})
                throw thrown instanceof UnreadMessage
                    ? thrown
                    : new SentCall(messageOf(thrown))
            }
            // A call the server refused is the tool's answer, failed, as Claude Code would show it.
            if (called?.error !== undefined)
                return {
                    content: [
                        {
                            type: 'text',
                            text: called.error.message ?? 'failed',
                        },
                    ],
                    isError: true,
                }
            return answerOf(called?.result)
        },
        async list(signal) {
            const tools: ListedTool[] = []
            let cursor: string | undefined
            do {
                const page = (
                    await wire.send(
                        {
                            id: ++asked,
                            method: 'tools/list',
                            params: cursor === undefined ? {} : { cursor },
                        },
                        signal,
                    )
                )?.result as
                    { tools?: ListedTool[]; nextCursor?: string } | undefined
                tools.push(...(page?.tools ?? []))
                cursor = page?.nextCursor
            } while (cursor !== undefined)
            return tools
        },
        lost: wire.lost,
        close: wire.close,
    }
}

/** An MCP tool result as a `ToolAnswer`: text and images as they are, anything else as its text or JSON. */
function answerOf(result: unknown): ToolAnswer {
    const { content, structuredContent, isError } = (result ?? {}) as {
        content?: {
            type: string
            text?: string
            data?: string
            mimeType?: string
            resource?: { text?: string }
        }[]
        structuredContent?: unknown
        isError?: boolean
    }
    const pieces: ToolAnswer['content'] = []
    for (const piece of content ?? [])
        if (piece.type === 'text')
            pieces.push({ type: 'text', text: piece.text ?? '' })
        else if (
            piece.type === 'image' &&
            piece.data !== undefined &&
            piece.mimeType !== undefined
        )
            pieces.push({
                type: 'image',
                data: piece.data,
                mimeType: piece.mimeType,
            })
        else
            pieces.push({
                type: 'text',
                text: piece.resource?.text ?? JSON.stringify(piece),
            })
    if (pieces.length === 0 && structuredContent !== undefined)
        pieces.push({ type: 'text', text: JSON.stringify(structuredContent) })
    return { content: pieces, isError: isError === true }
}

/**
 * A server run as its `command`, in an empty directory removed when it ends, with this process's
 * variables and its own `env` — as Claude Code runs one (44.15) — spoken to a line of JSON at a time.
 */
async function stdioWire(
    name: string,
    configuration: ServerConfiguration,
    life: AbortSignal,
): Promise<Wire> {
    const { directory, remove, removeNow } = scratchDirectory()
    if (life.aborted) {
        await remove()
        throw new Error('The call was ended.')
    }
    let child: Bun.Subprocess<'pipe', 'pipe', 'pipe'>
    try {
        child = Bun.spawn({
            cmd: [
                configuration.command as string,
                ...(configuration.args ?? []),
            ],
            cwd: directory,
            env: { ...Bun.env, ...configuration.env },
            stdin: 'pipe',
            stdout: 'pipe',
            stderr: 'pipe',
        })
    } catch (thrown) {
        await remove()
        throw new Error(
            `The ${name} MCP server could not be started: ${messageOf(thrown)}`,
        )
    }
    const end = (): void => {
        child.kill()
        removeNow()
    }
    life.addEventListener('abort', end, { once: true })
    const stderr = tailOf(child.stderr)
    let lost: string | undefined
    const waiting = new Map<
        number | string,
        (message: RpcMessage | undefined) => void
    >()
    const ended = (async () => {
        for await (const line of readLines(child.stdout)) {
            let message: RpcMessage
            try {
                message = JSON.parse(line) as RpcMessage
            } catch {
                // A line that is not JSON is the server's own chatter.
                continue
            }
            if (message.method === undefined) {
                if (message.id !== undefined) waiting.get(message.id)?.(message)
                continue
            }
            // A request of the server's — a root, a sample, a question — is one no model is here to answer.
            if (message.id !== undefined)
                child.stdin.write(
                    `${JSON.stringify(
                        message.method === 'ping'
                            ? { jsonrpc: '2.0', id: message.id, result: {} }
                            : {
                                  jsonrpc: '2.0',
                                  id: message.id,
                                  error: {
                                      code: -32601,
                                      message:
                                          'abide-bridge answers no request of a server.',
                                  },
                              },
                    )}\n`,
                )
        }
    })()
        .catch(() => {})
        .then(async () => {
            // One that closed its stdout answers nothing more, so it is ended rather than waited for.
            child.kill()
            const exited = await child.exited
            await stderr.read
            lost = `The ${name} MCP server exited ${exited}.\n${stderr.said()}`
            life.removeEventListener('abort', end)
            await remove()
            for (const answer of waiting.values()) answer(undefined)
        })
    return {
        async send(message, signal) {
            if (lost !== undefined) throw new Error(lost)
            const id = message.id
            const answered =
                id === undefined
                    ? undefined
                    : new Promise<RpcMessage | undefined>((resolve) => {
                          waiting.set(id, resolve)
                      })
            try {
                child.stdin.write(
                    `${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`,
                )
                await child.stdin.flush()
                if (answered === undefined) return undefined
                const reply = await within(answered, signal)
                if (reply === undefined)
                    throw new Error(
                        `${lost}\nIt had not answered ${message.method}.`,
                    )
                return reply
            } finally {
                if (id !== undefined) waiting.delete(id)
            }
        },
        lost: () => lost,
        async close() {
            child.kill()
            await ended
        },
    }
}

/**
 * 44.95 — the headers a server's `headersHelper` writes, run as Claude Code runs it: in a shell, told
 * the server's name and address, given ten seconds, its stdout a JSON object of text.
 */
async function helpedHeaders(
    name: string,
    configuration: ServerConfiguration,
    signal: AbortSignal,
): Promise<Record<string, string>> {
    if (configuration.headersHelper === undefined) return {}
    const child = Bun.spawn(['sh', '-c', configuration.headersHelper], {
        env: {
            ...Bun.env,
            CLAUDE_CODE_MCP_SERVER_NAME: name,
            CLAUDE_CODE_MCP_SERVER_URL: configuration.url as string,
        },
        stdout: 'pipe',
        stderr: 'pipe',
        timeout: HEADERS_HELPER_MILLISECONDS,
        signal,
    })
    const stderr = tailOf(child.stderr)
    const [written, exited] = await Promise.all([
        new Response(child.stdout).text(),
        child.exited,
        stderr.read,
    ])
    if (exited !== 0)
        throw new Error(
            `The ${name} MCP server's headersHelper exited ${exited}: ${stderr.said()}`,
        )
    let headers: unknown
    try {
        headers = JSON.parse(written)
    } catch {
        headers = undefined
    }
    if (
        headers === null ||
        typeof headers !== 'object' ||
        Array.isArray(headers) ||
        Object.values(headers).some((value) => typeof value !== 'string')
    )
        throw new Error(
            `The ${name} MCP server's headersHelper wrote no JSON object of text headers.`,
        )
    return headers as Record<string, string>
}

/** A server at an http address, each message posted, its answer read as JSON or from an event stream. */
async function httpWire(
    name: string,
    url: string,
    configuration: ServerConfiguration,
    life: AbortSignal,
): Promise<Wire> {
    const sentHeaders = async (): Promise<Record<string, string>> => ({
        ...configuration.headers,
        ...(await helpedHeaders(name, configuration, life)),
    })
    // ONE RUN OF THE HELPER FOR EVERY CALL IN FLIGHT: those refused together await the one that
    // replaces what they were all sent with.
    let sent = sentHeaders()
    await sent
    let sessionId: string | null = null
    let lost: string | undefined
    const post = async (
        message: Message,
        signal: AbortSignal,
        again: boolean,
    ): Promise<RpcMessage | undefined> => {
        const used = sent
        const headers: Record<string, string> = {
            ...(await used),
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
            'mcp-protocol-version': PROTOCOL_VERSION,
        }
        const carried = sessionId
        if (carried !== null) headers['mcp-session-id'] = carried
        const answer = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify({ jsonrpc: '2.0', ...message }),
            signal: AbortSignal.any([life, signal]),
        })
        sessionId = answer.headers.get('mcp-session-id') ?? sessionId
        // 44.111 — headers that have expired since it opened are written again, and once.
        if (
            answer.status === 401 &&
            again &&
            configuration.headersHelper !== undefined
        ) {
            await answer.body?.cancel()
            if (sent === used) {
                sent = sentHeaders()
                // Left as it was, the next call to be refused runs the helper again.
                sent.catch(() => {
                    sent = used
                })
            }
            try {
                await sent
            } catch (thrown) {
                throw new UnreadMessage(messageOf(thrown))
            }
            return post(message, signal, false)
        }
        if (answer.status === 401 || answer.status === 403) {
            await answer.body?.cancel()
            throw new UnreadMessage(
                `The ${name} MCP server asks for a sign-in (${answer.status}): a call carries only the headers its configuration names and its headersHelper writes, and none Claude Code signed in with.`,
            )
        }
        if (!answer.ok) {
            const failure = `The ${name} MCP server answered ${message.method} ${answer.status}: ${(await answer.text()).slice(0, 2000)}`
            if (answer.status !== 404) throw new Error(failure)
            // A 404 to a session's message is the server saying that session is over.
            if (carried !== null) lost = failure
            throw new UnreadMessage(failure)
        }
        if (message.id === undefined || answer.body === null) {
            await answer.body?.cancel()
            return undefined
        }
        if (
            !(answer.headers.get('content-type') ?? '')
                .toLowerCase()
                .includes('text/event-stream')
        )
            return (await answer.json()) as RpcMessage
        let data = ''
        for await (const each of readLines(answer.body)) {
            // An event stream's line may end CRLF, and a blank one is still blank.
            const line = each.endsWith('\r') ? each.slice(0, -1) : each
            if (line.startsWith('data:')) {
                data += `${data === '' ? '' : '\n'}${line.slice(5).trimStart()}`
                continue
            }
            if (line !== '' || data === '') continue
            const event = JSON.parse(data) as RpcMessage
            data = ''
            if (event.method === undefined && event.id === message.id)
                return event
        }
        throw new Error(
            `The ${name} MCP server ended its answer to ${message.method} without one.`,
        )
    }
    return {
        send: (message, signal) =>
            post(message, signal, message.method === 'tools/call'),
        lost: () => lost,
        async close() {
            if (sessionId === null || lost !== undefined) return
            await fetch(url, {
                method: 'DELETE',
                headers: { ...(await sent), 'mcp-session-id': sessionId },
            })
                .then((answer) => answer.body?.cancel())
                .catch(() => {})
        },
    }
}

// WHAT A BRIDGE DOES WITH WHAT A SITE SENDS IT, apart from how it is sent: each turn run with an
// agent of this machine, each MCP request and permission prompt it makes reported for the site to
// answer, and each reply handed back to it — and each call of one MCP tool, made with no model (44.93). `bridge.ts` carries it over a server-sent stream and posts; the native app's own
// bridge (44.77) carries it in its own process — one core, so a frame either learns is one both learn.

import type { ProviderEvent, ToolAnswer } from '@abide/abide/server'

import type { Agent, TurnRequest } from './agent.ts'
import { chats } from './chats.ts'
import { checkSiteConfig } from './checkSiteConfig.ts'
import { connections } from './connections.ts'
import { DRIVERS, runTurn } from './drivers.ts'
import { callGrant, PERMISSION_SERVER, QUESTION_TOOL } from './grant.ts'
import { messageOf } from './messageOf.ts'
import { openServer } from './openServer.ts'
import { SentCall } from './SentCall.ts'

// 44.24 — how long a relayed MCP request waits for the site's reply.
const REPLY_MILLISECONDS = 120_000

/** What a site asks of one call: the MCP tool, as `mcp__<server>__<tool>`, and its input. 44.93. */
export type CallRequest = {
    id: string
    name: string
    input: unknown
    /** The connection it is made on, or the server is started for it alone. 44.108. */
    connection?: string
}

/** What a site sends a bridge about its turns and calls; a cancel ends either. */
export type TurnFrame =
    | ({ type: 'turn' } & TurnRequest)
    | ({ type: 'call' } & CallRequest)
    | {
          type: 'reply'
          turn: string
          id: number
          reply: Record<string, unknown>
      }
    | { type: 'cancel'; turn: string }
    | { type: 'disconnect'; connection: string }
    | { type: 'close'; chat: string }
    | {
          type: 'permit'
          turn: string
          id: number
          allow: boolean
          /** What the person answered, where the prompt is `QUESTION_TOOL`'s. 44.129. */
          answers?: Record<string, string>
      }

/** What a bridge reports of a turn. */
export type TurnReport =
    | { type: 'event'; turn: string; event: ProviderEvent }
    | {
          type: 'mcp'
          turn: string
          id: number
          method: string
          params: unknown
      }
    | {
          type: 'permission'
          turn: string
          id: number
          name: string
          input: unknown
      }
    | { type: 'end'; turn: string }
    // `sent` where a call's server may have run it, so it is made no second time. 44.107.
    | { type: 'fail'; turn: string; message: string; sent?: boolean }
    | { type: 'answer'; turn: string; answer: ToolAnswer }
    | { type: 'refused'; turn: string; message: string }

/** A relayed MCP request the site has yet to reply to. */
type Waiting = {
    turn: string
    method: string
    answer: (reply: Record<string, unknown>) => void
    deadline: ReturnType<typeof setTimeout>
    /** The tool a prompt asks about. */
    tool: unknown
    /** A prompt's input, handed back as Claude Code's `updatedInput` where the page allows it. */
    input: unknown
}

/** 44.46 — the abort reason of a turn the site missed part of, which it reports failed with. */
class MissedTurn extends Error {}

/** A permission prompt's answer, as Claude Code reads its `--permission-prompt-tool`'s text. 44.81. */
function decided(
    allow: boolean,
    input: unknown,
    message: string,
): Record<string, unknown> {
    const decision = allow
        ? { behavior: 'allow', updatedInput: input }
        : { behavior: 'deny', message }
    return {
        result: { content: [{ type: 'text', text: JSON.stringify(decision) }] },
    }
}

/**
 * What Claude Code is answered where the site never replied: a prompt denied, a failed call, or a
 * JSON-RPC error.
 */
function unanswered(method: string, message: string): Record<string, unknown> {
    if (method === 'permission') return decided(false, undefined, message)
    return method === 'tools/call'
        ? {
              result: {
                  content: [{ type: 'text', text: message }],
                  isError: true,
              },
          }
        : { error: { code: -32603, message } }
}

/** What the bridge's own permission server answers Claude Code, short of a prompt. 44.81. */
function permissionServer(method: string, params: unknown): unknown {
    if (method === 'initialize')
        return {
            protocolVersion: (params as { protocolVersion?: string })
                ?.protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: PERMISSION_SERVER, version: '1' },
        }
    if (method === 'tools/list')
        return {
            tools: [
                {
                    name: 'ask',
                    description:
                        'Asks the person at the page whether a tool call may run.',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            tool_name: { type: 'string' },
                            input: { type: 'object' },
                            tool_use_id: { type: 'string' },
                        },
                    },
                },
            ],
        }
    return {}
}

/**
 * Serves the turns `site` sends, reporting each through `report`.
 *
 * `agent` answers which agent a turn runs, and `args` what the visitor gave it after `--` — or for the native app's own bridge, the app's `onPairing` arguments in the turn's request (44.78) —
 * and what each call is granted by (44.94).
 * `full` gives a turn everything the agent has, as the visitor running the native app has (44.78,
 * 44.82); otherwise the visitor's `--tools` in `args` narrows what a turn asks for (44.29).
 * `beforeTurn` runs ahead of each turn and call.
 */
export function serveTurns(options: {
    site: string
    agent: (asked: { id: string }) => Agent
    args: (asked: { id: string }) => readonly string[]
    full: boolean
    report: (report: TurnReport) => void
    say: (line: string) => void
    beforeTurn: () => Promise<void>
    replyMilliseconds?: number
    idleMilliseconds?: number
}): {
    /** Hands the core a frame the site sent. */
    take: (frame: TurnFrame) => void
    /** Ends `turn`, reporting it failed with `message`. 44.46. */
    miss: (turn: string, message: string) => void
    /** Ends every turn, the way a cancel does, and every connection and chat. */
    cancelAll: () => void
    /** Ends every turn and stops the MCP server. */
    stop: () => void
} {
    const { site, report } = options
    const replyMilliseconds = options.replyMilliseconds ?? REPLY_MILLISECONDS
    const waiting = new Map<number, Waiting>()
    const answer = (id: number, reply: Record<string, unknown>): void => {
        const waiter = waiting.get(id)
        if (waiter === undefined) return
        waiting.delete(id)
        clearTimeout(waiter.deadline)
        waiter.answer(reply)
    }
    const turns = new Map<string, AbortController>()
    const kept = connections()
    let asked = 0
    const secret = crypto.randomUUID()
    // The turn each chat's Claude Code is running, by the address it was given.
    const carrying = new Map<string, string>()
    // TOOLS ARE RELAYED, NEVER CALLED FROM HERE: Claude Code is handed an MCP server on loopback, behind
    // a path no other process is told, and each request it makes there is reported for the site to
    // answer. Beside it, under `/permission`, the server whose one tool is each permission prompt
    // (44.81): answered here but for the prompt itself, which is reported for the page to answer.
    const shim = Bun.serve({
        hostname: '127.0.0.1',
        port: 0,
        // A tool call takes as long as its handler does: the reply deadline (44.24) bounds the wait,
        // where bun's own idle timeout would cut every call past 10 seconds.
        idleTimeout: 0,
        async fetch(request) {
            const [, given, address, server] = new URL(
                request.url,
            ).pathname.split('/')
            // A chat's Claude Code asks as whichever turn it is running.
            const turn =
                address === undefined
                    ? undefined
                    : (carrying.get(address) ?? address)
            if (
                given !== secret ||
                turn === undefined ||
                !turns.has(turn) ||
                (server !== undefined && server !== 'permission')
            )
                return new Response(null, { status: 404 })
            if (request.method !== 'POST')
                return new Response(null, {
                    status: 405,
                    headers: { allow: 'POST' },
                })
            const message = (await request.json()) as {
                id?: number | string
                method: string
                params?: unknown
            }
            // A notification is acknowledged here; there is nothing for the site to answer.
            if (message.id === undefined)
                return new Response(null, { status: 202 })
            const prompted =
                server === 'permission' && message.method === 'tools/call'
            if (server === 'permission' && !prompted)
                return Response.json({
                    jsonrpc: '2.0',
                    id: message.id,
                    result: permissionServer(message.method, message.params),
                })
            const id = ++asked
            const method = prompted ? 'permission' : message.method
            const { tool_name, input } = (
                prompted
                    ? ((message.params as { arguments?: unknown })?.arguments ??
                      {})
                    : {}
            ) as { tool_name?: string; input?: unknown }
            const reply = new Promise<Record<string, unknown>>((done) => {
                waiting.set(id, {
                    turn,
                    method,
                    answer: done,
                    tool: tool_name,
                    input,
                    // 44.24 — a reply lost on the way is a failure Claude Code is told of.
                    deadline: setTimeout(
                        () =>
                            answer(
                                id,
                                unanswered(
                                    method,
                                    `${site} sent no reply within ${replyMilliseconds} ms.`,
                                ),
                            ),
                        replyMilliseconds,
                    ),
                })
            })
            if (prompted)
                report({
                    type: 'permission',
                    turn,
                    id,
                    name: tool_name ?? '',
                    input,
                })
            else
                report({
                    type: 'mcp',
                    turn,
                    id,
                    method: message.method,
                    params: message.params,
                })
            return Response.json({
                jsonrpc: '2.0',
                id: message.id,
                ...(await reply),
            })
        },
    })

    const mcpUrl = (id: string): string =>
        `http://127.0.0.1:${shim.port}/${secret}/${id}`
    const held = chats({
        mcpUrl,
        carry(id, turn) {
            if (turn === undefined) carrying.delete(id)
            else carrying.set(id, turn)
        },
        ...(options.idleMilliseconds === undefined
            ? {}
            : { idleMilliseconds: options.idleMilliseconds }),
    })

    // ONE LIFECYCLE for a turn and a call: registered to be cancelled, readied, worked, and answered
    // once — by what it settled to, or a cancel's own reason where one cut it — and then forgotten.
    // A cancel or a signal aborts with no reason of its own, and ends the turn as asked.
    const served = async (
        id: string,
        work: (signal: AbortSignal) => Promise<TurnReport>,
        ended?: () => void,
    ): Promise<void> => {
        const controller = new AbortController()
        turns.set(id, controller)
        const missed = (): string | undefined =>
            controller.signal.reason instanceof MissedTurn
                ? controller.signal.reason.message
                : undefined
        try {
            await options.beforeTurn()
            const settled = await work(controller.signal)
            const message = missed()
            report(
                message === undefined
                    ? settled
                    : { type: 'fail', turn: id, message, sent: true },
            )
        } catch (thrown) {
            report({
                type: 'fail',
                turn: id,
                message: missed() ?? messageOf(thrown),
                ...(thrown instanceof SentCall || missed() !== undefined
                    ? { sent: true }
                    : {}),
            })
        } finally {
            turns.delete(id)
            ended?.()
        }
    }

    const run = (turn: TurnRequest): Promise<void> =>
        served(
            turn.id,
            async (signal) => {
                const agent = {
                    agent: options.agent(turn),
                    args: [...options.args(turn)],
                    full: options.full,
                    say: options.say,
                }
                checkSiteConfig(turn.config)
                const launch = await DRIVERS[agent.agent.name].launchOf(
                    turn,
                    agent,
                )
                const said = (event: ProviderEvent): void =>
                    report({ type: 'event', turn: turn.id, event })
                // 44.117 — on the Claude Code its chat keeps open, or one of its own.
                if (turn.chat === undefined)
                    await runTurn(
                        turn,
                        launch,
                        mcpUrl(turn.id),
                        agent,
                        signal,
                        said,
                    )
                else
                    await held.turn(
                        turn,
                        turn.chat,
                        launch,
                        agent,
                        signal,
                        said,
                    )
                return { type: 'end', turn: turn.id }
            },
            () => {
                for (const [id, waiter] of waiting)
                    if (waiter.turn === turn.id)
                        answer(id, unanswered(waiter.method, 'The turn ended.'))
            },
        )

    // 44.93, 44.97 — A CALL IS MADE AS IT ARRIVES, beside every other call and turn, by the grant a turn
    // naming its tool alone would have (44.94), on the visitor's server started for it alone (44.95),
    // or on the one its connection keeps open (44.108).
    const call = (asked: CallRequest): Promise<void> =>
        served(asked.id, async (signal) => {
            const granted = await callGrant(
                asked.name,
                options.args(asked),
                options.full,
                options.agent(asked).name,
            )
            if (granted.refused !== undefined) {
                options.say(granted.refused)
                return {
                    type: 'refused',
                    turn: asked.id,
                    message: granted.refused,
                }
            }
            if (asked.connection !== undefined)
                return {
                    type: 'answer',
                    turn: asked.id,
                    answer: await kept.call(
                        asked.connection,
                        {
                            server: granted.server,
                            configuration: granted.configuration,
                            name: granted.name,
                            input: asked.input,
                        },
                        signal,
                    ),
                }
            // 44.95 — with no connection kept, the server as 44.58 finds it is started for the one
            // call and ended with it.
            const server = await openServer(
                granted.server,
                granted.configuration,
                signal,
            )
            try {
                const answer = await server.call(
                    granted.name,
                    asked.input,
                    signal,
                )
                return { type: 'answer', turn: asked.id, answer }
            } finally {
                await server.close()
            }
        })

    const cancelAll = (): void => {
        for (const controller of turns.values()) controller.abort()
        kept.endAll()
        held.closeAll()
    }
    return {
        take(frame) {
            if (frame.type === 'turn') void run(frame)
            else if (frame.type === 'call') void call(frame)
            else if (frame.type === 'reply') {
                // A reply answers an MCP request, and a permit a prompt: neither stands in for the other.
                if (waiting.get(frame.id)?.method !== 'permission')
                    answer(frame.id, frame.reply)
            } else if (frame.type === 'permit') {
                const waiter = waiting.get(frame.id)
                if (
                    waiter?.method !== 'permission' ||
                    waiter.turn !== frame.turn
                )
                    return
                // 44.129 — a question alone takes anything of the page's into its input: every other
                // tool runs with what was asked about, whatever the site sends.
                const input =
                    frame.answers !== undefined && waiter.tool === QUESTION_TOOL
                        ? {
                              ...(waiter.input as object),
                              answers: frame.answers,
                          }
                        : waiter.input
                answer(
                    frame.id,
                    decided(
                        frame.allow,
                        input,
                        'The person at the page said no.',
                    ),
                )
            } else if (frame.type === 'disconnect') kept.end(frame.connection)
            else if (frame.type === 'close') held.close(frame.chat)
            else turns.get(frame.turn)?.abort()
        },
        miss(turn, message) {
            turns.get(turn)?.abort(new MissedTurn(message))
        },
        cancelAll,
        stop() {
            cancelAll()
            shim.stop(true)
        },
    }
}

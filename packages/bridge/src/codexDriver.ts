// CODEX, RUN AS ITS APP SERVER: `codex app-server`, spoken to in JSON-RPC over stdio, one thread to a run.
//
// HELD TO THE SITE'S TOOLS by the thread itself (44.15): `isolatedDynamicTools` starts one with none of
// Codex's own tools, none of the visitor's instructions, skills or MCP servers, and only the tools it is
// handed — and Codex says in its answer that it did. A release that does not say so is one that ignored
// the field, so it is refused before it is asked anything.
//
// RUN FULL (44.82), it is Codex as the visitor has it: their configuration, writing in its own empty
// directory alone, with whatever it would do past that asked of the page.

import type { ToolAnswer } from '@abide/abide/server'

import type { AgentOptions, AgentProcess, Driver, Launch } from './agent.ts'
import { effortWithin } from './effortWithin.ts'
import { SERVER_NAME, takeFlag, visitorServers } from './grant.ts'
import { launchOf } from './launchOf.ts'
import { grantedName, MACHINE_SERVER, machineServer } from './machineServer.ts'
import { RpcProcess } from './RpcProcess.ts'
import { scratchDirectory } from './scratchDirectory.ts'
import { allowedByPage, calledAt, toolsAt } from './siteServer.ts'
import { resultBlocks, StreamedAnswer } from './StreamedAnswer.ts'

const MACHINE_PREFIX = `${MACHINE_SERVER}__`

/** A thread item, with the fields the bridge reads of whichever type it is. */
type Item = {
    type: string
    id: string
    tool?: string
    server?: string
    arguments?: unknown
    command?: string
    aggregatedOutput?: string | null
    exitCode?: number | null
    changes?: unknown
    query?: string
    status?: string
    contentItems?: { type: string; text?: string }[] | null
    result?: { content?: Parameters<typeof resultBlocks>[0] } | null
    error?: { message?: string } | null
}

type Notice = {
    item?: Item
    itemId?: string
    delta?: string
    turn?: { id: string; status: string; error?: { message?: string } | null }
    tokenUsage?: {
        last: {
            inputTokens: number
            cachedInputTokens: number
            outputTokens: number
        }
    }
}

/** The items that are a call, by the tool a page reads each as: the one Claude Code names alike. */
function callOf(item: Item): { name: string; input: unknown } | undefined {
    switch (item.type) {
        case 'dynamicToolCall':
            return {
                name: item.tool?.startsWith(MACHINE_PREFIX)
                    ? grantedName(item.tool.slice(MACHINE_PREFIX.length))
                    : (item.tool ?? ''),
                input: item.arguments,
            }
        case 'mcpToolCall':
            return {
                name:
                    item.server === SERVER_NAME
                        ? (item.tool ?? '')
                        : `mcp__${item.server}__${item.tool}`,
                input: item.arguments,
            }
        case 'commandExecution':
            return { name: 'Bash', input: { command: item.command } }
        case 'fileChange':
            return { name: 'Edit', input: { changes: item.changes } }
        case 'webSearch':
            return { name: 'WebSearch', input: { query: item.query } }
        default:
            return undefined
    }
}

/** What the call `item` answered, once it is over. */
function answerOf(item: Item): ToolAnswer {
    if (item.type === 'mcpToolCall' && item.result != null)
        return {
            content: (item.result.content ?? []) as ToolAnswer['content'],
            isError: item.status === 'failed',
        }
    const text =
        item.error?.message ?? item.aggregatedOutput ?? item.status ?? ''
    return {
        content: [{ type: 'text', text }],
        isError: item.status === 'failed' || item.status === 'declined',
    }
}

/** A Messages API block of the prompt, as Codex is handed one. */
function inputOf(block: unknown): unknown[] {
    const { type, text, source, title, content } = block as {
        type: string
        text?: string
        title?: string
        source?:
            | string
            | {
                  type: string
                  media_type?: string
                  data?: string
                  url?: string
                  content?: string | unknown[]
              }
        content?: unknown[]
    }
    const words = (said: string): unknown => ({
        type: 'text',
        text: said,
        text_elements: [],
    })
    if (type === 'text') return text === '' ? [] : [words(text ?? '')]
    if (type === 'search_result')
        return [
            words(`<search_result title="${title}" source="${source}">`),
            ...(content ?? []).flatMap(inputOf),
            words('</search_result>'),
        ]
    if (typeof source === 'object') {
        if (type === 'image' && source.type === 'base64')
            return [
                {
                    type: 'image',
                    url: `data:${source.media_type};base64,${source.data}`,
                },
            ]
        if (type === 'image' && source.type === 'url')
            return [{ type: 'image', url: source.url }]
        if (type === 'document' && source.type === 'text')
            return [
                words(
                    `<document title="${title ?? ''}">\n${source.data}\n</document>`,
                ),
            ]
        if (type === 'document' && source.type === 'content')
            return typeof source.content === 'string'
                ? [words(source.content)]
                : (source.content ?? []).flatMap(inputOf)
    }
    throw new Error(
        `Codex can’t be handed this ${type}: it takes words, images and files of text.`,
    )
}

/** The tools of the turn at `mcpUrl` and of `machine`, as Codex is handed tools of its client's. */
async function dynamicTools(
    mcpUrl: string,
    machine: string | undefined,
): Promise<unknown[]> {
    const tools: unknown[] = []
    for (const [url, prefix] of [
        [mcpUrl, ''],
        [machine, MACHINE_PREFIX],
    ] as const)
        if (url !== undefined)
            for (const tool of await toolsAt(url))
                tools.push({
                    type: 'function',
                    name: `${prefix}${tool.name}`,
                    description: tool.description ?? '',
                    inputSchema: tool.inputSchema,
                })
    return tools
}

/** The MCP servers a full thread is started with beside the visitor's own: the site's, and each their `--mcp-config` names. */
async function threadServers(
    mcpUrl: string,
    args: readonly string[],
): Promise<Record<string, unknown>> {
    const config: Record<string, unknown> = {
        [`mcp_servers.${SERVER_NAME}`]: {
            url: mcpUrl,
            // 44.81 — the site's own tools are approved without asking.
            default_tools_approval_mode: 'approve',
        },
    }
    const sources = takeFlag([...args], ['--mcp-config'])
    if (sources !== undefined)
        for (const [name, server] of await visitorServers(
            sources,
            'codex',
            false,
        )) {
            const { command, args, env, url, headers } = server as Record<
                string,
                unknown
            >
            config[`mcp_servers.${name}`] =
                url === undefined
                    ? { command, args: args ?? [], env: env ?? {} }
                    : { url, http_headers: headers ?? {} }
        }
    return config
}

async function start(
    launch: Launch,
    mcpUrl: string,
    { agent, full, args }: AgentOptions,
): Promise<AgentProcess> {
    const { directory, remove, removeNow } = scratchDirectory()
    const { config } = launch
    let rpc: RpcProcess
    try {
        rpc = new RpcProcess([agent.command, 'app-server'], directory)
    } catch (thrown) {
        await remove()
        throw thrown
    }
    const machine =
        full || launch.grant.mcp.length === 0
            ? undefined
            : machineServer(launch, mcpUrl)
    let thread: { id: string; model: string; effort?: string } | undefined
    let settled = false
    // Whether anything but a tool of the site's ran, which may have left something running. 44.121.
    let ranOwn = false
    // The turn being read, or none between two.
    let reading:
        | {
              answer: StreamedAnswer
              end: () => void
              fail: (thrown: unknown) => void
          }
        | undefined
    // What the bridge answered a call, whole: Codex says it back without its images.
    const answers = new Map<string, ToolAnswer>()
    // The last call begun of each MCP server, which is the one an approval names no tool of.
    const begun = new Map<string, Item>()

    rpc.onNotice = (method, params) => {
        const notice = params as Notice
        if (reading === undefined) return
        const { answer } = reading
        const { item } = notice
        if (method === 'item/agentMessage/delta')
            answer.text(notice.delta ?? '')
        else if (method === 'item/started' && item !== undefined) {
            const call = callOf(item)
            if (call === undefined) return
            if (item.type !== 'dynamicToolCall') {
                if (!full) {
                    // 44.15 — nothing of its own is there to run, so one that ran is a broken promise.
                    reading.fail(
                        new Error(
                            `Codex ran ${call.name}, which this site was not given.`,
                        ),
                    )
                    rpc.kill()
                    return
                }
                if (item.server !== SERVER_NAME) ranOwn = true
                if (item.server !== undefined) begun.set(item.server, item)
            }
            answer.call(item.id, call.name, call.input)
            if (answer.isLast()) {
                // 44.11 — ended with the call unanswered; asked for next, it is no turn's to run.
                settled = false
                answer.end('tool_use')
                reading.end()
                reading = undefined
                rpc.kill()
            }
        } else if (method === 'item/completed' && item !== undefined) {
            if (item.type === 'agentMessage') answer.endText()
            const call = callOf(item)
            if (call === undefined) return
            // One Codex refused or searched for is said only once it is over.
            answer.call(item.id, call.name, call.input)
            const answered = answers.get(item.id) ?? answerOf(item)
            answers.delete(item.id)
            answer.result(
                item.id,
                resultBlocks(answered.content),
                answered.isError,
            )
        } else if (
            method === 'thread/tokenUsage/updated' &&
            notice.tokenUsage !== undefined
        ) {
            const { inputTokens, cachedInputTokens, outputTokens } =
                notice.tokenUsage.last
            answer.used(
                inputTokens - cachedInputTokens,
                cachedInputTokens,
                outputTokens,
            )
        } else if (method === 'turn/completed') {
            if (notice.turn?.status === 'completed') {
                answer.end('end_turn')
                reading.end()
            } else {
                settled = false
                reading.fail(
                    new Error(
                        notice.turn?.error?.message ?? 'The turn was ended.',
                    ),
                )
            }
        }
    }

    rpc.onRequest = async (method, params) => {
        const asked = params as {
            callId: string
            tool: string
            arguments: unknown
            command?: string | null
            reason?: string | null
            grantRoot?: string | null
            serverName: string
            _meta?: {
                codex_approval_kind?: string
                tool_params?: unknown
            } | null
        }
        // 44.11 — a turn ended at its last run is what asked.
        if (reading === undefined) throw new Error('The turn ended.')
        if (method === 'item/tool/call') {
            const ofMachine = asked.tool.startsWith(MACHINE_PREFIX)
            const answered = await calledAt(
                ofMachine && machine !== undefined ? machine.url : mcpUrl,
                ofMachine
                    ? asked.tool.slice(MACHINE_PREFIX.length)
                    : asked.tool,
                asked.arguments,
            )
            answers.set(asked.callId, answered)
            const contentItems: unknown[] = []
            for (const piece of answered.content)
                contentItems.push(
                    piece.type === 'text'
                        ? { type: 'inputText', text: piece.text }
                        : {
                              type: 'inputImage',
                              imageUrl: `data:${piece.mimeType};base64,${piece.data}`,
                          },
                )
            return { success: !answered.isError, contentItems }
        }
        // 44.81 — what Codex would ask is asked of the page; held to the site's tools, there is nothing to ask.
        if (method === 'item/commandExecution/requestApproval')
            return {
                decision:
                    full &&
                    (await allowedByPage(mcpUrl, 'Bash', {
                        command: asked.command ?? asked.reason ?? '',
                    }))
                        ? 'accept'
                        : 'decline',
            }
        if (method === 'item/fileChange/requestApproval')
            return {
                decision:
                    full &&
                    (await allowedByPage(mcpUrl, 'Edit', {
                        reason: asked.reason,
                        directory: asked.grantRoot,
                    }))
                        ? 'accept'
                        : 'decline',
            }
        if (method === 'mcpServer/elicitation/request') {
            const call = begun.get(asked.serverName)
            const allowed =
                full &&
                asked._meta?.codex_approval_kind === 'mcp_tool_call' &&
                call !== undefined &&
                (await allowedByPage(
                    mcpUrl,
                    `mcp__${asked.serverName}__${call.tool}`,
                    asked._meta.tool_params ?? call.arguments,
                ))
            return {
                action: allowed ? 'accept' : 'decline',
                content: allowed ? {} : null,
                _meta: null,
            }
        }
        if (method === 'item/permissions/requestApproval')
            return { permissions: {}, scope: 'turn' }
        if (method === 'item/tool/requestUserInput') return { answers: {} }
        throw new Error(`abide-bridge answers no ${method}.`)
    }

    /** The thread, started by the first turn: its tools are asked of the site as that turn's. */
    const threadOf = async (): Promise<NonNullable<typeof thread>> => {
        if (thread !== undefined) return thread
        await rpc.request('initialize', {
            clientInfo: {
                name: 'abide_bridge',
                title: 'Abide Bridge',
                version: '1',
            },
            capabilities: { experimentalApi: true },
        })
        rpc.notify('initialized')
        const { account, requiresOpenaiAuth } = await rpc.request<{
            account: unknown
            requiresOpenaiAuth: boolean
        }>('account/read', {})
        if (account === null && requiresOpenaiAuth)
            throw new Error('Codex is not signed in. Run `codex login`.')
        const started = await rpc.request<{
            isolatedDynamicTools?: boolean
            thread: { id: string }
            model: string
        }>('thread/start', {
            cwd: directory,
            ephemeral: true,
            ...(config.codex?.model === undefined
                ? {}
                : { model: config.codex.model }),
            ...(full
                ? {
                      approvalPolicy: 'on-request',
                      approvalsReviewer: 'user',
                      sandbox: 'workspace-write',
                      baseInstructions: config.systemPrompt,
                      developerInstructions: config.appendSystemPrompt,
                      config: await threadServers(mcpUrl, args),
                  }
                : {
                      isolatedDynamicTools: true,
                      environments: [],
                      dynamicTools: await dynamicTools(mcpUrl, machine?.url),
                      // Both are asked for whole, so neither is Codex's own in the site's name.
                      baseInstructions:
                          config.systemPrompt ??
                          'You answer the person at a website, with the tools it gives you.',
                      developerInstructions: config.appendSystemPrompt ?? '',
                  }),
        })
        if (!full && started.isolatedDynamicTools !== true)
            throw new Error(
                'This Codex can’t be held to a site’s own tools. Update it, or allow the site full access.',
            )
        thread = { id: started.thread.id, model: started.model }
        if (config.effort !== undefined) {
            const { data } = await rpc.request<{
                data: {
                    model: string
                    supportedReasoningEfforts: { reasoningEffort: string }[]
                }[]
            }>('model/list', { includeHidden: true })
            const offered = data.find(
                ({ model }) => model === started.model,
            )?.supportedReasoningEfforts
            const effort = effortWithin(
                config.effort,
                (offered ?? []).map(({ reasoningEffort }) => reasoningEffort),
            )
            if (effort !== undefined) thread.effort = effort
        }
        return thread
    }

    return {
        async turn(prompt, signal, report) {
            settled = true
            const stop = (): void => {
                settled = false
                rpc.kill()
            }
            signal.addEventListener('abort', stop, { once: true })
            if (signal.aborted) stop()
            try {
                const input = prompt.flatMap(inputOf)
                const { id, model, effort } = await threadOf()
                const over = Promise.withResolvers<void>()
                reading = {
                    answer: new StreamedAnswer(report, model, launch.maxTurns),
                    end: over.resolve,
                    fail: over.reject,
                }
                void rpc.ended.then(() =>
                    over.reject(new Error('codex exited with no result')),
                )
                await rpc.request('turn/start', {
                    threadId: id,
                    input,
                    ...(effort === undefined ? {} : { effort }),
                })
                await over.promise
            } catch (thrown) {
                settled = false
                if (!signal.aborted) throw thrown
            } finally {
                reading = undefined
                signal.removeEventListener('abort', stop)
            }
        },
        reusable: () => rpc.alive && settled && !ranOwn,
        endInput() {
            // It ends with `end`: its input closed, the app server drops the turn it is running.
        },
        endNow() {
            rpc.kill()
            machine?.close()
            removeNow()
        },
        async end() {
            rpc.kill()
            machine?.close()
            await rpc.ended
            await remove()
        },
    }
}

/** Codex, run as its app server. */
export const codexDriver: Driver = { launchOf, start }

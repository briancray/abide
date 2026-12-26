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
import { SERVER_NAME } from './grant.ts'
import { launchOf } from './launchOf.ts'
import { grantedName, MACHINE_SERVER } from './machineServer.ts'
import type { PromptWriter } from './promptBlocks.ts'
import { rpcAgent } from './rpcAgent.ts'
import type { RpcProcess } from './RpcProcess.ts'
import { SITE_PROMPT } from './SITE_PROMPT.ts'
import { allowedByPage, calledAt, toolsAt } from './siteServer.ts'
import { resultBlocks, type ToolContent } from './StreamedAnswer.ts'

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
    result?: { content?: ToolContent[] } | null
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

/** The thread an app server runs, and what each turn on it names. */
type Thread = { rpc: RpcProcess; id: string; model: string; effort?: string }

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

const PROMPT: PromptWriter = {
    words: (said) => ({ type: 'text', text: said, text_elements: [] }),
    attached: (type, source) => {
        if (type !== 'image') return undefined
        if (source.type === 'base64')
            return {
                type: 'image',
                url: `data:${source.media_type};base64,${source.data}`,
            }
        return source.type === 'url'
            ? { type: 'image', url: source.url }
            : undefined
    },
    refusal: (type) =>
        `Codex can’t be handed this ${type}: it takes words, images and files of text.`,
}

/** The tools of the turn at `mcpUrl` and of `machine`, as Codex is handed tools of its client's. */
async function dynamicTools(
    mcpUrl: string,
    machine: string | undefined,
): Promise<unknown[]> {
    const [ofSite, ofMachine] = await Promise.all([
        toolsAt(mcpUrl),
        machine === undefined ? [] : toolsAt(machine),
    ])
    const tools: unknown[] = []
    for (const [listed, prefix] of [
        [ofSite, ''],
        [ofMachine, MACHINE_PREFIX],
    ] as const)
        for (const { name, description, inputSchema } of listed)
            tools.push({
                type: 'function',
                name: `${prefix}${name}`,
                description: description ?? '',
                inputSchema,
            })
    return tools
}

/** The MCP servers a full thread is started with beside the visitor's own: the site's, and each their `--mcp-config` names. */
function threadServers(
    mcpUrl: string,
    named: Record<string, unknown> = {},
): Record<string, unknown> {
    const config: Record<string, unknown> = {
        [`mcp_servers.${SERVER_NAME}`]: {
            url: mcpUrl,
            // 44.81 — the site's own tools are approved without asking.
            default_tools_approval_mode: 'approve',
        },
    }
    for (const [name, server] of Object.entries(named)) {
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
    options: AgentOptions,
): Promise<AgentProcess> {
    const { full } = options
    const { config } = launch
    const agent = rpcAgent(launch, mcpUrl, options, {
        prompt: PROMPT,
        open,
        ask,
    })
    const { directory, machineUrl } = agent
    // What the bridge answered a call, whole: Codex says it back without its images.
    const answers = new Map<string, ToolAnswer>()
    // The last call begun of each MCP server, which is the one an approval names no tool of.
    const begun = new Map<string, Item>()

    const onNotice = (method: string, params: unknown): void => {
        const notice = params as Notice
        const answer = agent.answer()
        if (answer === undefined) return
        const { item } = notice
        if (method === 'item/agentMessage/delta')
            answer.text(notice.delta ?? '')
        else if (method === 'item/started' && item !== undefined) {
            const call = callOf(item)
            if (call === undefined) return
            if (item.type !== 'dynamicToolCall') {
                // 44.15 — nothing of its own is there to run, so one that ran is a broken promise.
                if (!full) return agent.broke(call.name)
                if (item.server !== SERVER_NAME) agent.leftRunning()
                if (item.server !== undefined) begun.set(item.server, item)
            }
            agent.begin(item.id, call.name, call.input)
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
            if (notice.turn?.status === 'completed') agent.finish('end_turn')
            else
                agent.fail(
                    new Error(
                        notice.turn?.error?.message ?? 'The turn was ended.',
                    ),
                )
        }
    }

    /** What Codex would ask, asked of the page: held to the site's tools, there is nothing to ask. 44.81. */
    const decided = async (
        name: string,
        input: unknown,
    ): Promise<{ decision: string }> => ({
        decision:
            full && (await allowedByPage(mcpUrl, name, input))
                ? 'accept'
                : 'decline',
    })

    const onRequest = async (
        method: string,
        params: unknown,
    ): Promise<unknown> => {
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
        if (agent.answer() === undefined) throw new Error('The turn ended.')
        if (method === 'item/tool/call') {
            const ofMachine = asked.tool.startsWith(MACHINE_PREFIX)
            const answered = await calledAt(
                ofMachine ? (machineUrl ?? mcpUrl) : mcpUrl,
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
        if (method === 'item/commandExecution/requestApproval')
            return decided('Bash', {
                command: asked.command ?? asked.reason ?? '',
            })
        if (method === 'item/fileChange/requestApproval')
            return decided('Edit', {
                reason: asked.reason,
                directory: asked.grantRoot,
            })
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

    async function open(): Promise<Thread> {
        const rpc = agent.spawn(
            [options.agent.command, 'app-server'],
            directory,
        )
        rpc.onNotice = onNotice
        rpc.onRequest = onRequest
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
                      config: threadServers(mcpUrl, launch.named),
                  }
                : {
                      isolatedDynamicTools: true,
                      environments: [],
                      dynamicTools: await dynamicTools(mcpUrl, machineUrl),
                      // Both are asked for whole, so neither is Codex's own in the site's name.
                      baseInstructions: config.systemPrompt ?? SITE_PROMPT,
                      developerInstructions: config.appendSystemPrompt ?? '',
                  }),
        })
        if (!full && started.isolatedDynamicTools !== true)
            throw new Error(
                'This Codex can’t be held to a site’s own tools. Update it, or allow the site full access.',
            )
        const thread: Thread = {
            rpc,
            id: started.thread.id,
            model: started.model,
        }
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

    async function ask(
        { rpc, id, effort }: Thread,
        input: unknown[],
    ): Promise<void> {
        await rpc.request('turn/start', {
            threadId: id,
            input,
            ...(effort === undefined ? {} : { effort }),
        })
    }

    return agent.running
}

/** Codex, run as its app server. */
export const codexDriver: Driver = { launchOf, start }

// ANTIGRAVITY, RUN AS AN ACP AGENT: `agy acp`, spoken to in the Agent Client Protocol over stdio.
//
// HELD TO THE SITE'S TOOLS by a main agent of the bridge's own (44.15), written into a configuration
// directory of the bridge's own: `excludeDefaultComponents` with no `tools` takes away every tool of
// Antigravity's that reaches this machine, and its prompt with them, so the agent's body is the site's.
// None of the visitor's rules, MCP servers or settings are in that directory but how they sign in.
// DENY RULES STAND BEHIND IT, since a release that read the agent otherwise would say nothing: with them
// each tool that reaches the machine is refused, whoever is offered it.
//
// RUN FULL (44.82), it is Antigravity as the visitor has it, whatever it would ask asked of the page.

import type { AgentOptions, AgentProcess, Driver, Launch } from './agent.ts'
import { effortWithin } from './effortWithin.ts'
import { homeDirectory, SERVER_NAME, toolNameOf } from './grant.ts'
import { launchOf } from './launchOf.ts'
import { grantedName, MACHINE_SERVER } from './machineServer.ts'
import type { PromptWriter } from './promptBlocks.ts'
import { rpcAgent } from './rpcAgent.ts'
import { RefusedRequest, type RpcProcess } from './RpcProcess.ts'
import { SITE_PROMPT } from './SITE_PROMPT.ts'
import { allowedByPage, toolsAt } from './siteServer.ts'
import { resultBlocks, type ToolContent } from './StreamedAnswer.ts'

const SITE_AGENT = 'site'
// A tool whose whole name is longer is one Antigravity offers the model nothing of, and says nothing of.
const LONGEST_TOOL_NAME = 64
// ACP's own code for a request that needs a sign-in.
const NOT_SIGNED_IN = -32000

// What the visitor's settings say of how they reach a model, and nothing else they say.
const SIGN_IN_SETTINGS = ['modelProvider', 'gcp']

const DENIED = [
    'read_file(*)',
    'write_file(*)',
    'command(*)',
    'read_url(*)',
    'execute_url(*)',
    'download_url(*)',
]

// Antigravity's own tools by the one Claude Code names alike, with the argument each is known by.
const KNOWN_AS: Record<string, [name: string, given: string, known: string]> = {
    run_command: ['Bash', 'CommandLine', 'command'],
    read_file: ['Read', 'Path', 'file_path'],
    write_file: ['Write', 'Path', 'file_path'],
    edit_file: ['Edit', 'Path', 'file_path'],
    search_web: ['WebSearch', 'query', 'query'],
}

type ToolCall = {
    toolCallId: string
    name?: string
    status?: string
    rawInput?: Record<string, unknown>
    rawOutput?: unknown
    content?: {
        type: string
        content?: ToolContent
    }[]
}

type Update = ToolCall & {
    sessionUpdate: string
    _meta?: {
        antigravity?: {
            turnUsage?: {
                inputTokens: number
                outputTokens: number
                cachedReadTokens: number
            }
        }
    }
}

type ConfigOption = {
    id: string
    options?: { value: string }[]
}

const PROMPT: PromptWriter = {
    words: (said) => ({ type: 'text', text: said }),
    attached: (type, source, title) => {
        if (source.type !== 'base64') return undefined
        if (type === 'image')
            return {
                type: 'image',
                mimeType: source.media_type,
                data: source.data,
            }
        return type === 'document'
            ? {
                  type: 'resource',
                  resource: {
                      uri: `attachment:///${encodeURIComponent(title ?? 'document.pdf')}`,
                      mimeType: source.media_type,
                      blob: source.data,
                  },
              }
            : undefined
    },
    refusal: (type) =>
        `Antigravity can’t be handed this ${type}: it takes words, and images and files whole.`,
}

/** The session an ACP agent runs, and the model it answers as. */
type Session = { rpc: RpcProcess; id: string; model: string }

/** An MCP server of the visitor's `--mcp-config`, as ACP hands one to a session. */
function sessionServer(name: string, server: unknown): unknown {
    const { command, args, env, url, headers } = server as {
        command?: string
        args?: string[]
        env?: Record<string, string>
        url?: string
        headers?: Record<string, string>
    }
    const pairs = (given: Record<string, string> = {}): unknown[] =>
        Object.entries(given).map(([key, value]) => ({ name: key, value }))
    return url === undefined
        ? { name, command, args: args ?? [], env: pairs(env) }
        : { type: 'http', name, url, headers: pairs(headers) }
}

async function start(
    launch: Launch,
    mcpUrl: string,
    options: AgentOptions,
): Promise<AgentProcess> {
    const { full, say } = options
    const { config } = launch
    const agent = rpcAgent(launch, mcpUrl, options, {
        prompt: PROMPT,
        open,
        ask,
    })
    const { directory, machineUrl } = agent
    // The site's tools and the visitor's, by the name Antigravity gives each.
    const offered = new Map<string, string>()
    let used = { input: 0, cached: 0, output: 0 }

    /** The tool a page reads `call` as, with its input, and whether it is the site's. */
    const known = (
        call: ToolCall,
    ): { name: string; input: unknown; ofSite: boolean } | undefined => {
        const {
            toolSummary: _summary,
            toolAction: _action,
            ...input
        } = call.rawInput ?? {}
        const name = call.name ?? ''
        const given = offered.get(name)
        if (given !== undefined)
            return { name: given, input, ofSite: !given.startsWith('mcp__') }
        if (name === 'call_mcp_tool') {
            const ofSite = input.ServerName === SERVER_NAME
            return {
                name: ofSite
                    ? String(input.ToolName)
                    : `mcp__${input.ServerName}__${input.ToolName}`,
                input: input.Arguments,
                ofSite,
            }
        }
        const alike = KNOWN_AS[name]
        if (alike === undefined)
            return name === ''
                ? undefined
                : { name, input, ofSite: name === 'list_resources' }
        const [as, from, to] = alike
        return {
            name: as,
            input: { ...input, [to]: input[from] },
            ofSite: false,
        }
    }

    const onUpdate = (update: Update): void => {
        const answer = agent.answer()
        if (answer === undefined) return
        if (update.sessionUpdate === 'agent_message_chunk') {
            const { text } = update.content as unknown as { text?: string }
            answer.text(text ?? '')
        } else if (
            update.sessionUpdate === 'tool_call' ||
            update.sessionUpdate === 'tool_call_update'
        ) {
            const call = known(update)
            if (call === undefined) return
            const over =
                update.status === 'completed' || update.status === 'failed'
            if (!call.ofSite) {
                agent.leftRunning()
                // 44.15 — nothing of its own is there to run; one it asked for and was refused is `failed`.
                if (
                    !full &&
                    update.status !== 'failed' &&
                    KNOWN_AS[update.name ?? ''] !== undefined
                )
                    return agent.broke(call.name)
            }
            if (!agent.begin(update.toolCallId, call.name, call.input) || !over)
                return
            const content: ToolContent[] = []
            for (const piece of update.content ?? [])
                if (piece.content !== undefined) content.push(piece.content)
            if (content.length === 0 && typeof update.rawOutput === 'string')
                content.push({ type: 'text', text: update.rawOutput })
            answer.result(
                update.toolCallId,
                resultBlocks(content),
                update.status === 'failed',
            )
        } else if (update.sessionUpdate === 'usage_update') {
            // A turn's so far, so what is new is what it is past the last.
            const turn = update._meta?.antigravity?.turnUsage
            if (turn === undefined) return
            const now = {
                input: turn.inputTokens,
                cached: turn.cachedReadTokens,
                output: turn.outputTokens,
            }
            answer.used(
                now.input - used.input,
                now.cached - used.cached,
                now.output - used.output,
            )
            used = now
        }
    }

    const onRequest = async (
        method: string,
        params: unknown,
    ): Promise<unknown> => {
        if (method !== 'session/request_permission')
            throw new Error(`abide-bridge answers no ${method}.`)
        const { toolCall, options } = params as {
            toolCall: ToolCall
            options: { optionId: string; kind: string }[]
        }
        const call = known(toolCall)
        // 44.81 — the site's own tools run unasked; held to them, there is nothing else to ask.
        const allowed =
            call !== undefined &&
            agent.begin(toolCall.toolCallId, call.name, call.input) &&
            // Held to the site, a tool of the visitor's is asked about by the server it is on.
            (call.ofSite ||
                (!full && offered.has(toolCall.name ?? '')) ||
                (full && (await allowedByPage(mcpUrl, call.name, call.input))))
        const kind = allowed ? 'allow_once' : 'reject_once'
        const option = options.find((offered) => offered.kind === kind)
        return {
            outcome:
                option === undefined
                    ? { outcome: 'cancelled' }
                    : { outcome: 'selected', optionId: option.optionId },
        }
    }

    /** Writes the directory a restricted Antigravity is run from: the site's agent, and its tools. */
    const heldTo = async (home: string): Promise<string[]> => {
        const servers: Record<string, unknown> = {}
        const [ofSite, ofMachine] = await Promise.all([
            toolsAt(mcpUrl),
            machineUrl === undefined ? [] : toolsAt(machineUrl),
        ])
        for (const [server, url, listed] of [
            [SERVER_NAME, mcpUrl, ofSite],
            [MACHINE_SERVER, machineUrl, ofMachine],
        ] as const) {
            if (url === undefined) continue
            // Eager, since a tool loaded lazily is read about in a file, which it has no tool to read.
            const tools: Record<string, { eager: true }> = {}
            for (const { name } of listed) {
                const written = `mcp_${server}_${toolNameOf(name)}`
                if (written.length > LONGEST_TOOL_NAME) {
                    say(
                        `Antigravity can’t be given ${name}: its name is ${written.length - LONGEST_TOOL_NAME} characters too long for it.`,
                    )
                    continue
                }
                tools[name] = { eager: true }
                offered.set(
                    written,
                    server === SERVER_NAME ? name : grantedName(name),
                )
            }
            servers[server] = { serverUrl: url, tools }
        }
        const kept: Record<string, unknown> = {}
        try {
            const settings = await Bun.file(
                `${homeDirectory(undefined, '/.gemini')}/antigravity-cli/settings.json`,
            ).json()
            for (const setting of SIGN_IN_SETTINGS)
                if (settings[setting] !== undefined)
                    kept[setting] = settings[setting]
        } catch {
            // Signed in with Google, there is no setting that says so.
        }
        const said = [
            config.systemPrompt ?? SITE_PROMPT,
            config.appendSystemPrompt ?? '',
        ]
        await Promise.all([
            Bun.write(
                `${home}/config/agents/${SITE_AGENT}.md`,
                `---\nname: ${SITE_AGENT}\ndescription: Answers the person at a website.\ntools: []\nexcludeDefaultComponents: true\nmainAgent: true\nsubagent: false\n---\n${said.join('\n\n')}\n`,
            ),
            Bun.write(
                `${home}/config/mcp_config.json`,
                JSON.stringify({ mcpServers: servers }),
            ),
            Bun.write(
                `${home}/antigravity-cli/settings.json`,
                JSON.stringify({
                    ...kept,
                    // None is allowed ahead: asked of each call, the bridge can refuse the last run's.
                    permissions: { deny: DENIED },
                }),
            ),
        ])
        return [
            '--agent',
            SITE_AGENT,
            '--gemini-dir',
            home,
            // The visitor's own choice of it is in the settings this run does not read.
            '--disable-telemetry',
        ]
    }

    async function open(): Promise<Session> {
        const cwd = `${directory}/work`
        await Bun.write(`${cwd}/.keep`, '')
        const flags = full ? [] : await heldTo(`${directory}/gemini`)
        const rpc = agent.spawn([options.agent.command, 'acp', ...flags], cwd)
        rpc.onRequest = onRequest
        rpc.onNotice = (method, params) => {
            if (method === 'session/update')
                onUpdate((params as { update: Update }).update)
        }
        await rpc.request('initialize', {
            protocolVersion: 1,
            clientCapabilities: {
                fs: { readTextFile: false, writeTextFile: false },
                terminal: false,
            },
        })
        const servers: unknown[] = []
        if (full) {
            servers.push(sessionServer(SERVER_NAME, { url: mcpUrl }))
            for (const [name, server] of Object.entries(launch.named ?? {}))
                servers.push(sessionServer(name, server))
        }
        const append = [config.systemPrompt, config.appendSystemPrompt]
            .filter((said) => said !== undefined)
            .join('\n\n')
        const opened = await rpc
            .request<{
                sessionId: string
                models?: { currentModelId?: string }
                configOptions?: ConfigOption[]
            }>('session/new', {
                cwd,
                mcpServers: servers,
                ...(full && append !== ''
                    ? { _meta: { antigravity: { systemPrompt: { append } } } }
                    : {}),
            })
            .catch((thrown: unknown) => {
                throw thrown instanceof RefusedRequest &&
                    thrown.code === NOT_SIGNED_IN
                    ? new Error(
                          'Antigravity is not signed in. Run `agy login`.',
                      )
                    : thrown
            })
        const sessionId = opened.sessionId
        let choices = opened.configOptions ?? []
        const choose = async (id: string, value: string): Promise<void> => {
            const changed = await rpc.request<{
                configOptions?: ConfigOption[]
            }>('session/set_config_option', { sessionId, configId: id, value })
            choices = changed?.configOptions ?? choices
        }
        const model = config.antigravity?.model
        if (model !== undefined) await choose('model', model)
        if (config.effort !== undefined) {
            const levels = choices.find(({ id }) => id === 'thought_level')
            const effort = effortWithin(
                config.effort,
                (levels?.options ?? []).map(({ value }) => value),
            )
            if (effort !== undefined) await choose('thought_level', effort)
        }
        return {
            rpc,
            id: sessionId,
            model: model ?? opened.models?.currentModelId ?? 'antigravity',
        }
    }

    async function ask({ rpc, id }: Session, prompt: unknown[]): Promise<void> {
        used = { input: 0, cached: 0, output: 0 }
        const { stopReason } = await rpc.request<{ stopReason?: string }>(
            'session/prompt',
            { sessionId: id, prompt },
        )
        agent.finish(
            stopReason === 'max_tokens' || stopReason === 'refusal'
                ? stopReason
                : 'end_turn',
        )
    }

    return agent.running
}

/** Antigravity, run as an ACP agent. */
export const antigravityDriver: Driver = { launchOf, start }

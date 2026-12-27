// 44.13 — THE AGENT ON THE VISITOR'S OWN MACHINE AS AN `Agent` — Claude Code, Codex or Antigravity,
// whichever they paired — reached through the bridge they
// paired (`bridgeRelay.ts`), or in the native app's window, through its own (44.77). It runs its own loop there; what this side does is hand it the
// turn and answer the MCP requests it makes from the `Toolbox` — in this request's scope, as this
// asker (44.7) — so its tools are the site's and nothing of the visitor's machine is one.
//
// THE VISITOR PICKS THE AGENT, so a site sets what every one of them reads, and under an agent's name what
// it alone does — and only options that shape the answer. What would give a site power over the visitor's machine — permissions,
// directory, settings, an MCP server — is not an option here at all, and its `tools`, built-in or of
// the visitor's own MCP servers, are a request the visitor grants or does not: the bridge decides
// (44.15, 44.16, 44.29, 44.82). What the agent would ask the visitor is a `permission` event, which the
// page answers through `permit` (44.81, 44.83).
//
// 44.93 — ONE TOOL OF THE VISITOR'S MACHINE CAN BE CALLED WITH NO MODEL, through `callTool`: the bridge
// speaks MCP to the server itself, under the grant a turn naming that tool alone would have, and
// asks nothing past it (44.94). Where the bridge cannot make it, a turn does (44.99). `connect` keeps the
// server of such calls open for whoever holds it, and no turn makes those (44.108).

// The bridge a pairing command names is the one installed beside this abide: the release whose
// relay this server speaks, and the one a native app runs in process.
import { type AgentName, AGENTS } from '@abide/bridge/AGENTS'
import bridgePackage from '@abide/bridge/package.json' with { type: 'json' }

import { PAIRING_ADDRESS } from '#shared/ADDRESSES.ts'
import type {
    AssistantContent,
    AssistantEvent,
    AssistantMessage,
} from '#shared/AssistantEvent.ts'
import { assistantMessage } from '#shared/assistantMessage.ts'
import { BRIDGE_SCHEME } from '#shared/BRIDGE_SCHEME.ts'
import type { BridgeStatus } from '#shared/BridgeStatus.ts'
import { mounted } from '#shared/mount.ts'
import { randomToken } from '#shared/randomToken.ts'
import { abortSignal } from '#shared/reactive/abortSignal.ts'
import { refuse } from '#shared/refuse.ts'
import { rpc } from '#shared/rpc.ts'
import { UNLISTED } from '#shared/UNLISTED.ts'

import {
    type Agent,
    type AgentEvent,
    blocksOf,
    forwardOf,
    type ToolAnswer,
    type Toolbox,
} from './assistant.ts'
import {
    type Asker,
    type CallConnection,
    closeChat,
    disconnect,
    type OpenChat,
    pairingArgs,
    pairingNow,
    pairingStatus,
    permit as permitPrompt,
    runCall,
    runTurn,
    settingAgent,
    watchFollowedPairing,
} from './bridgeRelay.ts'
import { callerOf } from './callerOf.ts'
import { config, listSetting, ownOrigin, settingOn } from './config.ts'
import { mcpFailure } from './generatedSurfaces.ts'
import { followedOwn, mountedOwn } from './mountHandlers.ts'
import { fromNativeWindow, windowScope } from './nativeWindow.ts'
import { signedInAs } from './principal.ts'
import {
    askingRequest,
    inOpenScope,
    releaseScope,
    request,
} from './requestScope.ts'
import { shellQuoted } from './shellQuoted.ts'

/**
 * What a site sets for a turn on the visitor's own agent, whichever that is, and the tools of the
 * visitor's machine it asks for: built-in by name, or of the visitor's own MCP servers as
 * `mcp__<server>__<tool>`. What one agent alone reads is under its name, and the others never see it.
 */
export type BridgeConfig = {
    /** A system prompt in place of the agent's own. */
    systemPrompt?: string | undefined
    /** Words added after the system prompt. */
    appendSystemPrompt?: string | undefined
    /** How hard the model thinks: the hardest it offers that is no harder than this. */
    effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max' | undefined
    /** 44.29 — the tools of the visitor's machine the turn asks for, built-in by name or `mcp__<server>__<tool>`; one is available only where the visitor's own `--tools` grants it too. None by default. */
    tools?: string[] | undefined
    /** What Claude Code alone reads. */
    claudeCode?:
        | {
              /** The model that answers, laid on as `--model`. The visitor's default where none is given. */
              model?: string | undefined
              /** The model used where `model` is overloaded, laid on as `--fallback-model`. */
              fallbackModel?: string | undefined
              /** The most a turn may spend, in US dollars, laid on as `--max-budget-usd`. A run with a budget is never kept between turns (44.122). */
              maxBudgetUsd?: number | undefined
              /** Beta headers the API is sent, laid on comma-joined as `--betas`. */
              betas?: string[] | undefined
              /** Tools the model may not call, laid on comma-joined as `--disallowedTools`. */
              disallowedTools?: string[] | undefined
          }
        | undefined
    /** What Codex alone reads. */
    codex?:
        | {
              /** The model that answers. The visitor's default where none is given. */
              model?: string | undefined
          }
        | undefined
    /** What Antigravity alone reads. */
    antigravity?:
        | {
              /** The model that answers. The visitor's default where none is given. */
              model?: string | undefined
          }
        | undefined
}

/**
 * The tools a pairing command grants, as the visitor would after its `--` (44.32), whether it asks for
 * everything the visitor's agent has, as their `--full` (44.85), the app's note on why, which
 * the question a link asks shows as its own words (44.91), and the one agent it pairs (44.139).
 */
type PairingOptions = Pick<BridgeConfig, 'tools'> & {
    /** 44.85 — asks for everything the visitor's agent has, as their `--full` grants it. */
    full?: boolean | undefined
    /** 44.91 — the app's note on why, shown in the question the pairing link asks. */
    note?: string | undefined
    /** 44.139 — the one agent a bridge it pairs may run, whichever others the visitor has. */
    agent?: AgentName | undefined
}

/** The visitor's own agent, reached through the bridge paired to their browser. */
function bridgeAgent(config: BridgeConfig = {}): Agent {
    return {
        async *run(messages, tools, limits) {
            yield* turnOf(asker(), messages, tools, limits, config, undefined)
        },
    }
}

/** A turn answering `messages` on the agent `asking` reaches, of `chat` where one is open. */
async function* turnOf(
    asking: Asker,
    messages: Parameters<Agent['run']>[0],
    tools: Toolbox,
    { maxTurns, signal }: Parameters<Agent['run']>[2],
    config: BridgeConfig,
    chat: OpenChat | undefined,
): AsyncGenerator<AgentEvent> {
    // 44.103 — refused before the bridge is asked, rather than answered by Claude Code's 400.
    for (const message of messages)
        for (const piece of message.content)
            if (!cachedAnHour(piece))
                throw refuse(
                    400,
                    `A ${piece.type} in the transcript is cached for five minutes, and Claude Code, which may answer it, caches for an hour after it — name ttl: '1h'. RULEBOOK 44.103.`,
                )
    yield* runTurn({
        ...asking,
        prompt: foldedContent(messages),
        config,
        maxTurns,
        // 44.17 — answered by the app's own MCP surface, through the turn's `Toolbox`.
        answer: (method, params) =>
            forwardOf(tools)(method, params).catch((thrown: unknown) =>
                mcpFailure(-32603, String(thrown)),
            ),
        signal,
        chat,
    })
}

/**
 * The visitor's own agent, kept running between the turns of one conversation, so
 * each after the first starts no process: until it is disposed, its life its holder's and no
 * request's. 44.117.
 *
 * A turn it cannot take — another conversation's, an edited transcript's, one asked while it answers —
 * is run as `agent.bridge`'s is, so sharing one is never wrong, and only slower.
 */
function open(config: BridgeConfig = {}): Agent & AsyncDisposable {
    const chat: OpenChat = {
        id: randomToken(9, 'base64url'),
        key: '',
        bridge: undefined,
        turn: '',
        continuing: undefined,
    }
    // What its agent holds, as a page sends it back, and the turn that left it so.
    let holds: { turn: string; transcript: unknown } | undefined
    let busy = false
    let closed = false
    return {
        async *run(messages, tools, limits) {
            if (closed)
                throw new Error(
                    'abide: a agent.bridge.open was asked to run after it was disposed. RULEBOOK 44.117.',
                )
            const asking = asker()
            // 44.119 — one answering already takes no other.
            if (busy) {
                yield* turnOf(
                    asking,
                    messages,
                    tools,
                    limits,
                    config,
                    undefined,
                )
                return
            }
            busy = true
            try {
                const last = messages.at(-1) as (typeof messages)[number]
                chat.continuing =
                    holds !== undefined &&
                    Bun.deepEquals(
                        holds.transcript,
                        transcriptOf(messages.slice(0, -1)),
                        true,
                    )
                        ? { continues: holds.turn, next: foldedContent([last]) }
                        : undefined
                // 44.120 — who asks, and the tools they are offered.
                chat.key = JSON.stringify([
                    asking.caller,
                    asking.signedIn,
                    tools.list,
                ])
                // Unknown until this one has ended well: a turn cut short left words no page has.
                holds = undefined
                const events: AgentEvent[] = []
                for await (const event of turnOf(
                    asking,
                    messages,
                    tools,
                    limits,
                    config,
                    chat,
                )) {
                    events.push(event)
                    yield event
                }
                holds = {
                    turn: chat.turn,
                    transcript: transcriptOf([
                        ...messages,
                        // A result's `value` is beside its block (44.106), so without it they fold alike.
                        ...assistantMessage(
                            'assistant',
                            events as AssistantEvent[],
                        ),
                    ]),
                }
            } finally {
                busy = false
                // Disposed while it answered, it is ended now that it has.
                if (closed) closeChat(chat)
            }
        },
        async [Symbol.asyncDispose]() {
            closed = true
            closeChat(chat)
        },
    }
}

/** What of `messages` a model is shown, as it reads once sent: compared with what one was shown. 44.118. */
function transcriptOf(messages: readonly AssistantMessage[]): unknown {
    const shown: AssistantMessage[] = []
    for (const { role, content } of messages)
        shown.push({
            role,
            content:
                typeof content === 'string'
                    ? [{ type: 'text', text: content }]
                    : content,
        })
    return JSON.parse(JSON.stringify(shown))
}

/**
 * Whether `piece`, and every block inside it, is cached for an hour where it is cached at all. 44.103.
 *
 * Claude Code puts breakpoints of an hour of its own after the transcript, and the API refuses a
 * five-minute breakpoint ahead of an hour's.
 */
function cachedAnHour(piece: AssistantContent): boolean {
    // A block the model writes may carry any field, `cache_control` the API's own among them.
    const cached = (
        piece as { cache_control?: { ttl?: string | undefined } | undefined }
    ).cache_control
    if (cached != null && cached.ttl !== '1h') return false
    const inner =
        piece.type === 'search_result'
            ? piece.content
            : piece.type === 'tool_result' && Array.isArray(piece.content)
              ? piece.content
              : piece.type === 'document' &&
                  piece.source.type === 'content' &&
                  typeof piece.source.content !== 'string'
                ? piece.source.content
                : []
    for (const block of inner) if (!cachedAnHour(block)) return false
    return true
}

// 44.5 — the blocks, other than words and calls, a prompt carries in their place.
const HANDED_ON = new Set(['image', 'document', 'search_result'])

/**
 * The transcript as the one message the agent is sent, as Messages API blocks: earlier turns folded
 * above the last, each image in its place, and each tool call and what it answered written out in
 * words, since a call this agent did not make is none it can be handed as one. 44.5.
 */
function foldedContent(
    messages: (AssistantMessage & { content: AssistantContent[] })[],
): unknown[] {
    const pieces: AssistantContent[] = []
    let words = messages.length > 1 ? '<conversation>\n' : ''
    const last = messages.length - 1
    for (let index = 0; index <= last; index++) {
        const message = messages[index] as (typeof messages)[number]
        if (index < last) words += `<${message.role}>\n`
        for (let at = 0; at < message.content.length; at++) {
            const piece = message.content[at] as AssistantContent
            if (at > 0) words += '\n'
            if (piece.type === 'text') {
                words += piece.text
                continue
            }
            if (piece.type === 'tool_use') {
                words += `<tool_use name="${piece.name}">${JSON.stringify(piece.input)}</tool_use>`
                continue
            }
            if (piece.type === 'tool_result') {
                words += `<tool_result${piece.is_error === true ? ' error' : ''}>`
                const answered =
                    typeof piece.content === 'string'
                        ? [{ type: 'text' as const, text: piece.content }]
                        : (piece.content ?? [])
                for (const block of answered)
                    if (block.type === 'text') words += block.text
                    else {
                        pieces.push({ type: 'text', text: words }, block)
                        words = ''
                    }
                words += '</tool_result>'
                continue
            }
            // Reasoning another run wrote, and what the API's own tools wrote into it, are that
            // run's, and none a prompt carries.
            if (!HANDED_ON.has(piece.type)) continue
            pieces.push({ type: 'text', text: words }, piece)
            words = ''
        }
        if (index < last) words += `\n</${message.role}>\n`
        if (index === last - 1) words += '</conversation>\n\n'
    }
    pieces.push({ type: 'text', text: words })
    return blocksOf(pieces)
}

/** Who asks of a pairing, as the request in scope says. */
function asker(): Asker {
    return {
        caller: askingCaller(),
        signedIn: signedInAs(),
        local: fromNativeWindow(),
    }
}

/** The browser asking, which a pairing is to. 44.13. */
function askingCaller(): string {
    const caller = callerOf()
    if (caller === undefined)
        throw refuse(
            400,
            'A bridge pairs with a browser, and this request carries none: it has to come from a page.',
        )
    return caller
}

/**
 * The command and the link that pair a bridge by `code`, granting `tools`, asking for `full` and naming
 * `agent`, and the command that installs the app the link opens — of the release the command runs, 44.56.
 */
function commandFor(
    code: string,
    { tools, full, agent }: PairingOptions,
): { command: string; link: string; install: string } {
    const site = `${ownOrigin(request().url)}${mounted('')}`
    const granted = tools?.length ? tools.join(',') : undefined
    const query = new URLSearchParams({
        site,
        code,
        version: bridgePackage.version,
        // 44.136 — this release runs each agent, which a handler cannot tell of an earlier one.
        agents: '1',
    })
    if (granted !== undefined) query.set('tools', granted)
    if (full === true) query.set('full', '1')
    const flag = agent === undefined ? undefined : AGENTS[agent].flag
    if (flag !== undefined) query.set('agent', flag)
    // 44.76 — the site's own arguments after the tools, in the command and the install alike; the
    // link carries none (44.44), so an install is how a link opened later runs with them.
    const added = pairingArgs()
    const options =
        granted === undefined ? added : ['--tools', granted, ...added]
    return {
        command: `bunx @abide/bridge@${bridgePackage.version} ${site} ${code}${flag === undefined ? '' : ` --agent ${flag}`}${full === true ? ' --full' : ''}${afterDashes(options)}`,
        link: `${BRIDGE_SCHEME}://pair?${query}`,
        install: `bunx @abide/bridge@${bridgePackage.version} install${afterDashes(added)}`,
    }
}

/** ` -- ` and `words`, each quoted where a shell would split or expand it, or nothing for none. */
function afterDashes(words: readonly string[]): string {
    if (words.length === 0) return ''
    let line = ' --'
    for (const word of words)
        line += /^[\w@%+=:,./-]+$/.test(word)
            ? ` ${word}`
            : ` ${shellQuoted(word)}`
    return line
}

/**
 * This browser's pairing as it changes: unpaired, then paired the moment a bridge connects, and
 * unpaired again if it goes — following whoever signs in at the browser since — each status with the
 * command to run and the link to open. 44.20, 44.34, 44.59, 44.60.
 */
async function* pairing(
    options: PairingOptions = {},
): AsyncGenerator<BridgeStatus> {
    for await (const { code, ...state } of pairingStatus(
        askingCaller(),
        signedInAs(),
        options.tools ?? [],
        options.note,
        options.agent,
        request().signal,
        fromNativeWindow(),
    ))
        yield { ...state, ...commandFor(code, options) }
}

/**
 * Answers the `permission` event `id` a turn of this browser's bridge is waiting on, allowing the call
 * or not. 44.83. `answers` are the person's to a prompt whose `name` is `AskUserQuestion`: under each
 * question's text, the label chosen — several joined by `, ` — or their own words. 44.129.
 *
 * Throws 404 where no prompt of that id is waiting, and 400 for `answers` to any other prompt.
 */
function permit(
    id: string,
    allow: boolean,
    { answers }: { answers?: Record<string, string> | undefined } = {},
): void {
    permitPrompt({
        ...asker(),
        id,
        allow,
        answers,
    })
}

/**
 * What the MCP tool `tool` of the visitor's machine, named `mcp__<server>__<tool>`, answered `input`,
 * called through this browser's bridge with no model (44.93), or by a turn where the bridge could not
 * make the call itself (44.99). Ended where the request is, or `options.signal` aborts.
 *
 * Throws 409 where no bridge is paired, 403 where the visitor did not give the site the tool to call
 * (44.94), and 502 where neither the bridge nor a turn made the call, or it was made and not answered
 * (44.107).
 */
function callTool(
    tool: string,
    input: unknown,
    options: CallOptions = {},
): Promise<ToolAnswer> {
    return asAsker(options.signal, async (signal) => {
        const asking = asker()
        const called = await runCall({ ...asking, name: tool, input, signal })
        return called ?? calledByTurn(asking, tool, input, signal)
    })
}

/** What a direct call takes beside its tool and input. */
type CallOptions = {
    /** What ends the call, its tool's run with it. */
    signal?: AbortSignal | undefined
}

/**
 * Runs `body` as who asks: the request being answered or — 44.113 — outside one, the native app's
 * window, as a conversation there runs (44.100). It is handed what ends the call: the caller's
 * `given`, and the request or the app's own life.
 */
async function asAsker<Answer>(
    given: AbortSignal | undefined,
    body: (signal: AbortSignal) => Promise<Answer>,
): Promise<Answer> {
    const asking = askingRequest()
    const owner = asking === undefined ? abortSignal() : asking.signal
    const signal = given === undefined ? owner : AbortSignal.any([owner, given])
    if (asking !== undefined) return body(signal)
    const window = windowScope()
    if (window === undefined)
        throw new Error(
            'abide: an MCP tool was called outside a request, and there is no one to call it as — no request is being answered, and outside the native app there is no window to ask as. RULEBOOK 44.113.',
        )
    const { scope } = window
    try {
        return await inOpenScope(scope, () => body(signal))
    } finally {
        releaseScope(scope)
    }
}

/** One MCP server of the visitor's machine, kept open for every call made here. */
export type ToolConnection = {
    /** What `tool` of the server answered `input`. */
    callTool(
        tool: string,
        input: unknown,
        options?: CallOptions,
    ): Promise<ToolAnswer>
    /** Closes the connection, as `await using` does when its holder ends. */
    [Symbol.asyncDispose](): Promise<void>
}

/**
 * A connection to the MCP server `server` of the visitor's machine, opened by its first call and kept
 * for every one after it until it is disposed. 44.108.
 *
 * Its life is its holder's, and no request's. A call throws as `callTool`'s does, and 502 where the
 * server could not be reached or is lost — made by no turn.
 */
function connect(server: string): ToolConnection {
    const connection: CallConnection = {
        id: randomToken(9, 'base64url'),
        server,
        bridge: undefined,
    }
    const closing = new AbortController()
    return {
        callTool(tool, input, { signal: given } = {}) {
            return asAsker(
                given === undefined
                    ? closing.signal
                    : AbortSignal.any([closing.signal, given]),
                async (signal) =>
                    // Never `undefined`: what a connection could not make is thrown.
                    (await runCall({
                        ...asker(),
                        name: `mcp__${server}__${tool}`,
                        input,
                        signal,
                        connection,
                    })) as ToolAnswer,
            )
        },
        async [Symbol.asyncDispose]() {
            closing.abort()
            disconnect(connection)
        },
    }
}

/**
 * 44.99 — THE CALL THE BRIDGE COULD NOT MAKE, made by the cheapest turn that makes it: the one tool
 * granted, the model told the input, a prompt for that call allowed as the call itself would be
 * (44.94), and the run ended the moment the tool answers — so what is returned is the tool's answer,
 * never the model's copy of it, and no tokens are spent past the call.
 */
async function calledByTurn(
    asking: Asker,
    tool: string,
    input: unknown,
    signal: AbortSignal,
): Promise<ToolAnswer> {
    let callId: string | undefined
    for await (const event of runTurn({
        ...asking,
        prompt: [
            {
                type: 'text',
                text: `Call the tool ${tool} once, with exactly this input, and do nothing else.\n\n${JSON.stringify(input ?? {})}`,
            },
        ],
        config: {
            claudeCode: { model: 'haiku' },
            effort: 'low',
            tools: [tool],
        },
        maxTurns: 2,
        answer: () => Promise.resolve(mcpFailure(-32601, 'no tools')),
        signal,
    })) {
        if (
            event.type === 'content_block_start' &&
            event.content_block.type === 'tool_use' &&
            event.content_block.name === tool &&
            callId === undefined
        )
            callId = event.content_block.id
        else if (event.type === 'permission')
            permitPrompt({
                ...asking,
                id: event.id,
                allow: event.name === tool,
            })
        else if (event.type === 'tool_result' && event.tool_use_id === callId)
            // 44.18 — leaving the turn ends it on the bridge, before the model writes a word about the answer.
            return {
                content: mcpContentOf(event.content),
                isError: event.is_error,
            }
    }
    throw refuse(
        502,
        `The call failed: the bridge could not reach ${tool}, and the agent did not call it.`,
    )
}

/** A tool result's blocks as the MCP content a `ToolAnswer` holds: words, and an image as its bytes. */
function mcpContentOf(
    content: Extract<AgentEvent, { type: 'tool_result' }>['content'],
): ToolAnswer['content'] {
    const pieces: ToolAnswer['content'] = []
    for (const block of content)
        if (block.type === 'text')
            pieces.push({ type: 'text', text: block.text })
        else if (block.source.type === 'base64')
            pieces.push({
                type: 'image',
                data: block.source.data,
                mimeType: block.source.media_type,
            })
    return pieces
}

/** The visitor's own agent, with the pairing that reaches it. */
export const bridge: typeof bridgeAgent & {
    callTool: typeof callTool
    connect: typeof connect
    open: typeof open
    pairing: typeof pairing
    permit: typeof permit
} = Object.assign(bridgeAgent, {
    callTool,
    connect,
    open,
    pairing,
    permit,
})

// 44.67 — THE PAIRING A BROWSER'S `pairing` READS, as a handler abide mounts rather than one each app
// writes: the asking browser's pairing as it stands, granting the tools `ABIDE_BRIDGE_TOOLS` names,
// asking for full access where `ABIDE_BRIDGE_FULL` is on (44.85), with `ABIDE_BRIDGE_NOTE` (44.91), and
// pairing the agent `ABIDE_BRIDGE_AGENT` names alone (44.139).
// 44.74 — THE SERVER DECIDES THEM: the parameter is declared only so the value is keyed and the call
// runs it (1.7, as `health`'s is), and whatever a request names in it is never read. 44.68 — on no
// generated surface.
//
// 44.75, 18.36 — NOT A STREAM: a page follows it over the mux it already holds, and is sent a refresh
// whenever the pairing changes or its code expires, so no http connection is held while it watches.
const pairingHandler = rpc((): BridgeStatus | Promise<BridgeStatus> => {
    const tools = listSetting('ABIDE_BRIDGE_TOOLS')
    const noted = config.peek()?.ABIDE_BRIDGE_NOTE
    const agent = settingAgent()
    const { code, missing, ...state } = pairingNow(
        askingCaller(),
        signedInAs(),
        tools,
        typeof noted === 'string' && noted !== '' ? noted : undefined,
        agent,
        fromNativeWindow(),
    )
    const command = commandFor(code, {
        ...(tools.length === 0 ? {} : { tools }),
        full: settingOn('ABIDE_BRIDGE_FULL'),
        agent,
    })
    const status = (found: string[]): BridgeStatus => ({
        ...state,
        missing: found,
        ...command,
    })
    return Array.isArray(missing) ? status(missing) : missing.then(status)
}, UNLISTED)

/** The handler `/__abide/pairing` is answered by, followed over the mux. */
export const PAIRING_MOUNT = followedOwn(
    mountedOwn(PAIRING_ADDRESS, 'pairing', pairingHandler),
    watchFollowedPairing,
)

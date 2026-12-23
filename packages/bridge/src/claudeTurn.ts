// ONE TURN OF THE CLAUDE CODE ON THIS MACHINE, run for a site and translated into the events abide's
// `assistant` yields. Claude Code runs its own loop; its tools are the site's, reached through the MCP
// server this bridge runs on loopback, and whatever built-in tools the visitor gave this bridge.
//
// THE SITE ASKS, THE VISITOR GRANTS (44.15, 44.16, 44.29). Every option is Claude Code's own, by name:
// a site's is laid on as its flag where it only shapes the answer, and its `tools` are a request the
// visitor's own `--tools` narrows (`grant.ts`). What reaches this machine — a user's settings, a
// project's CLAUDE.md, the files around it, its shell, the web from its network, its MCP servers — is
// the visitor's to give, on the bridge's command line, and nothing the site sends can. A bridge run
// `--full` (44.82) is given all of it, as `claude` run in an empty directory is.
//
// A TOOL OF THIS MACHINE IS APPROVED AS AUTO MODE DECIDES, and what it would ask is asked of the page
// (44.81): the site's own tools alone are approved without asking.

import type { ClaudeCodeConfig, ProviderEvent } from '@abide/abide/server'

import { disclaimed } from './disclaimed.ts'
import {
    type Grant,
    grantFor,
    PERMISSION_SERVER,
    SERVER_NAME,
    takeFlag,
    withheldNotices,
} from './grant.ts'
import { readLines } from './readLines.ts'
import { scratchDirectory } from './scratchDirectory.ts'
import { tailOf } from './tailOf.ts'

// Every tool of that server, as `--allowedTools` names them.
const SERVER_TOOLS = `mcp__${SERVER_NAME}`
const TOOL_PREFIX = `${SERVER_TOOLS}__`
/** The tool each permission prompt is asked of, as `--permission-prompt-tool` names it. 44.81. */
const PERMISSION_TOOL = `mcp__${PERMISSION_SERVER}__ask`

/** What the site asks of one turn: its one message, as Messages API blocks. */
export type TurnRequest = {
    id: string
    prompt: unknown[]
    config: ClaudeCodeConfig
    maxTurns: number
    chat?: ChatRequest
}

/**
 * The open chat a turn is of (44.117): what else has to be as it was for its Claude Code to be handed
 * this turn, the turn that Claude Code ran last where the transcript goes on from it, and the message
 * that goes on — the turn's `prompt` being the whole transcript, for a Claude Code that holds none of it.
 */
export type ChatRequest = {
    id: string
    key: string
    continues?: string
    next?: unknown[]
}

/** What a tool answered, as a `user` line carries it: its words, or blocks — an image as the API's or as MCP's. */
type Answered = {
    type: string
    text?: string
    source?: unknown
    data?: string
    mimeType?: string
}

type CodeLine = {
    type: string
    subtype?: string
    // The call of the parent's that a helper agent's own line belongs to, and `null` on the parent's.
    parent_tool_use_id?: string | null
    // A task's, on a `task_` line: which, and where it is.
    task_id?: string
    status?: string
    patch?: { status?: string }
    // The Messages API's own event, as Claude Code streamed it.
    event?: {
        type: string
        content_block?: { type: string; name?: string }
    }
    message?: {
        content:
            | string
            | {
                  type: string
                  name?: string
                  input?: unknown
                  tool_use_id?: string
                  content?: Answered[] | string
                  is_error?: boolean
              }[]
    }
    is_error?: boolean
    result?: string
}

type ResultContent = Extract<ProviderEvent, { type: 'tool_result' }>['content']

// 44.16 — the options a site may set: each only shapes the answer, and reaches nothing of this machine.
// Keyed by `ClaudeCodeConfig`'s own keys, so a key added on abide's side is a compile error here
// until it is decided whether a site may set it.
const SITE_OPTIONS = new Set(
    Object.keys({
        model: true,
        fallbackModel: true,
        systemPrompt: true,
        appendSystemPrompt: true,
        effort: true,
        maxBudgetUsd: true,
        betas: true,
        disallowedTools: true,
    } satisfies Record<keyof Omit<ClaudeCodeConfig, 'tools'>, true>),
)

/** Claude Code's flag for an option named in camelCase: `fallbackModel` is `--fallback-model`. */
function flagOf(option: string): string {
    return `--${option.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`
}

/**
 * The flags carrying what a site set, in Claude Code's own spelling, a list's values comma-joined.
 *
 * Throws where the site set an option it may not (44.16).
 */
function siteFlags(config: Omit<ClaudeCodeConfig, 'tools'>): string[] {
    const flags: string[] = []
    for (const option in config) {
        // Read as it arrived: the site's config is JSON, whatever its type said.
        const value: unknown = config[option as keyof typeof config]
        if (value === undefined) continue
        if (!SITE_OPTIONS.has(option))
            throw new Error(
                `This bridge takes no \`${option}\` from a site (44.16): what reaches the visitor's machine is theirs to pass to abide-bridge.`,
            )
        flags.push(
            flagOf(option),
            Array.isArray(value) ? value.join(',') : String(value),
        )
    }
    return flags
}

/**
 * Whether `args` set a permission mode of their own. Auto mode is then left out rather than overridden:
 * a Claude Code that has none refuses the flag as it reads it, whatever a later one says. 44.81.
 */
export function namesPermissionMode(args: readonly string[]): boolean {
    for (const arg of args)
        if (arg === '--permission-mode' || arg.startsWith('--permission-mode='))
            return true
    return false
}

/** Why a Claude Code that said `stderr` exited, where it is one too old for auto mode. 44.128. */
function lacksAutoMode(stderr: string): string | undefined {
    return /option '--permission-mode[^\n]*argument 'auto' is invalid|unknown option '--permission-mode/.test(
        stderr,
    )
        ? 'This Claude Code is too old to run in the `auto` permission mode this bridge starts it in. Update it with `claude update`.'
        : undefined
}

/**
 * Every flag but the protocol's: the site's, then auto mode, then the visitor's — so theirs wins where
 * two set one — and of a bridge not run `--full`, the tools the site asked for and the visitor granted
 * (44.29) and no setting source where the visitor named none. The site's own tools are approved
 * without asking, beside whatever the visitor's `--allowedTools` approves.
 * Beside them, what the site was given of this machine (`grantFor`).
 */
async function launchFlags(
    config: ClaudeCodeConfig,
    visitor: string[],
    full: boolean,
): Promise<{ flags: string[]; grant: Grant }> {
    const { tools: asked, ...options } = config
    // 44.82 — the visitor's options as they gave them, and Claude Code's own settings and servers.
    const { grant, args: given } = await grantFor(asked ?? [], visitor, full)
    const allowed = takeFlag(given, ['--allowedTools', '--allowed-tools'])
    const sources = full ? [] : takeFlag(given, ['--setting-sources'])
    const flags = [
        ...siteFlags(options),
        ...(namesPermissionMode(given) ? [] : ['--permission-mode', 'auto']),
        ...given,
        '--allowedTools',
        SERVER_TOOLS,
        ...(allowed ?? []),
    ]
    if (!full)
        flags.push(
            '--tools',
            grant.builtIn.join(','),
            '--setting-sources',
            (sources ?? []).join(','),
            '--strict-mcp-config',
        )
    return { flags, grant }
}

/** What a tool answered, as the Messages API's blocks for a `tool_result`: its words, and its images. */
function blocksOf(content: Answered[] | string | undefined): ResultContent {
    if (typeof content === 'string') return [{ type: 'text', text: content }]
    const blocks: ResultContent = []
    for (const piece of content ?? [])
        if (piece.type === 'text' && piece.text !== undefined)
            blocks.push({ type: 'text', text: piece.text })
        else if (piece.type === 'image' && piece.source !== undefined)
            blocks.push(piece as ResultContent[number])
        else if (piece.type === 'image' && piece.data !== undefined)
            blocks.push({
                type: 'image',
                source: {
                    type: 'base64',
                    media_type: piece.mimeType as 'image/png',
                    data: piece.data,
                },
            })
    return blocks
}

/**
 * The API's event as Claude Code streamed it, a call to one of the site's tools named as the site
 * lists it rather than as Claude Code's MCP server prefixes it. 44.2, 44.50.
 */
function siteNamed(event: NonNullable<CodeLine['event']>): ProviderEvent {
    const block = event.content_block
    if (
        event.type !== 'content_block_start' ||
        block?.type !== 'tool_use' ||
        block.name?.startsWith(TOOL_PREFIX) !== true
    )
        return event as ProviderEvent
    return {
        ...event,
        content_block: { ...block, name: block.name.slice(TOOL_PREFIX.length) },
    } as ProviderEvent
}

/** A Claude Code running, handed one message at a time. */
export type ClaudeProcess = {
    /**
     * Runs `prompt`, reporting each event, until Claude Code ends it. Throws where it fails, with what
     * it said — an `ExitedClaude` where it exited first. `signal` aborting ends the process.
     */
    turn(
        prompt: unknown[],
        signal: AbortSignal,
        report: (event: ProviderEvent) => void,
    ): Promise<void>
    /** Whether it can be handed another: alive, its last turn ended well, and nothing left running. 44.121. */
    reusable(): boolean
    /** Nothing more is asked of it, so it ends with the turn it was handed. */
    endInput(): void
    /** Ends it, its directory removed by the time this returns. */
    endNow(): void
    end(): Promise<void>
}

/** Claude Code gone before it ended a turn. */
export class ExitedClaude extends Error {}

/** What every Claude Code of a bridge is run with, and by. */
export type ClaudeOptions = {
    claude: string
    claudeArgs: string[]
    /** Everything `claude` has is given, as by the native app's own bridge. 44.78, 44.82. */
    full: boolean
    say: (line: string) => void
}

/** What a turn's Claude Code is launched with, and whether a budget caps the whole of its run. */
export type Launch = { flags: string[]; servers: unknown; budgeted: boolean }

/** How `turn` is launched, each tool it asked for and was not given said. */
export async function launchOf(
    turn: TurnRequest,
    options: ClaudeOptions,
): Promise<Launch> {
    const { flags, grant } = await launchFlags(
        turn.config,
        options.claudeArgs,
        options.full,
    )
    if (!options.full)
        for (const notice of withheldNotices(grant)) options.say(notice)
    const budgeted = takeFlag([...flags], ['--max-budget-usd']) !== undefined
    return {
        flags: [...flags, '--max-turns', String(turn.maxTurns)],
        servers: grant.servers,
        budgeted,
    }
}

// 44.121 — THE BUILT-IN TOOLS THAT LEAVE NOTHING RUNNING once they have answered. A list of what is
// safe rather than of what is not: one Claude Code adds is not kept over until it is read here.
const SETTLED_TOOLS = new Set([
    'Read',
    'Grep',
    'Glob',
    'Edit',
    'Write',
    'NotebookEdit',
    'WebFetch',
    'WebSearch',
    'ToolSearch',
    'TodoWrite',
])

// 44.121 — what a task has ended as, once a `task_` line says so: Claude Code's own terminal statuses
// (2.1.332). Any other, or one it adds, leaves the task running.
const ENDED_TASKS = new Set(['completed', 'failed', 'killed'])

// 44.124 — how often a turn is told its helper agents are at work, at most: a helper streams every token.
const HELPER_PING_MILLISECONDS = 1_000

/** Starts Claude Code as `launch` says, its site's MCP server at `mcpUrl`. */
export async function startClaude(
    launch: Launch,
    mcpUrl: string,
    { claude, full }: ClaudeOptions,
): Promise<ClaudeProcess> {
    const { directory, remove, removeNow } = scratchDirectory()
    const config = `${directory}/mcp.json`
    let child: Bun.Subprocess<'pipe', 'pipe', 'pipe'>
    try {
        await Bun.write(
            config,
            JSON.stringify({
                mcpServers: {
                    // 44.82 — a full bridge's Claude Code reads the visitor's servers where `claude` would.
                    ...(full ? {} : (launch.servers as object)),
                    [SERVER_NAME]: { type: 'http', url: mcpUrl },
                    [PERMISSION_SERVER]: {
                        type: 'http',
                        url: `${mcpUrl}/permission`,
                    },
                },
            }),
        )
        // 44.125 — and so with the environment as it is NOW: without one, the command is found on the
        // `PATH` the process started with, where a native app assigns the login shell's after.
        const { cmd, env } = disclaimed(
            [
                claude,
                ...launch.flags,
                // The protocol's own, last so that nothing before them overrides one.
                '-p',
                '--input-format',
                'stream-json',
                '--output-format',
                'stream-json',
                '--verbose',
                '--include-partial-messages',
                '--no-session-persistence',
                '--permission-prompt-tool',
                PERMISSION_TOOL,
                '--mcp-config',
                config,
            ],
            { ...Bun.env },
        )
        child = Bun.spawn({
            cmd,
            cwd: directory,
            env,
            stdin: 'pipe',
            stdout: 'pipe',
            stderr: 'pipe',
        })
    } catch (thrown) {
        await remove()
        throw thrown
    }
    const stderr = tailOf(child.stderr)
    let alive = true
    let settled = false
    // 44.121 — the tasks started and not yet ended: a helper agent answering in the foreground ends
    // before its call is answered, and one left in the background does not.
    const tasks = new Set<string>()
    // The turn being read, or none between two.
    let reading:
        | {
              report: (event: ProviderEvent) => void
              end: () => void
              fail: (thrown: unknown) => void
          }
        | undefined
    let pinged = Number.NEGATIVE_INFINITY
    const take = (text: string): void => {
        const line = JSON.parse(text) as CodeLine
        // 44.124 — a helper agent's own calls and results are its work, not the turn's answer: the turn
        // hears only that it is at work, so one waiting on its helpers is not a silent one.
        if (typeof line.parent_tool_use_id === 'string') {
            const now = performance.now()
            if (
                reading !== undefined &&
                now - pinged >= HELPER_PING_MILLISECONDS
            ) {
                pinged = now
                reading.report({ type: 'ping' })
            }
            return
        }
        if (line.type === 'system') {
            if (line.subtype?.startsWith('task_') === true) {
                const task = line.task_id ?? ''
                const status = line.status ?? line.patch?.status
                if (line.subtype === 'task_started') tasks.add(task)
                else if (status !== undefined && ENDED_TASKS.has(status))
                    tasks.delete(task)
            }
            return
        }
        if (reading === undefined) {
            // 44.121 — what it says with no turn asking is no turn's, so it is asked nothing more.
            if (
                line.type === 'stream_event' ||
                line.type === 'assistant' ||
                line.type === 'user' ||
                line.type === 'result'
            )
                child.kill()
            return
        }
        // 44.2 — each run as the API streamed it, event for event: Claude Code's partial
        // messages are the API's own events, and nothing is reshaped but a site tool's name.
        if (line.type === 'stream_event' && line.event !== undefined)
            reading.report(siteNamed(line.event))
        // A call whole, its input with it: whether what it started ends with it.
        else if (
            line.type === 'assistant' &&
            Array.isArray(line.message?.content)
        ) {
            for (const block of line.message.content)
                if (block.type === 'tool_use' && !settles(block))
                    settled = false
        }
        // What a call answered, which Claude Code reports in the user message it sends back.
        else if (line.type === 'user' && Array.isArray(line.message?.content)) {
            for (const block of line.message.content)
                if (block.type === 'tool_result')
                    reading.report({
                        type: 'tool_result',
                        tool_use_id: block.tool_use_id as string,
                        content: blocksOf(block.content),
                        is_error: block.is_error === true,
                    })
        } else if (line.type === 'result') {
            // The turn cap ends the answer as `provider.claudeApi`'s does: a call left unanswered.
            if (line.subtype === 'error_max_turns') {
                settled = false
                reading.end()
            } else if (line.is_error === true) {
                settled = false
                reading.fail(new Error(line.result ?? line.subtype ?? 'failed'))
            } else reading.end()
        }
    }
    const read = (async () => {
        try {
            for await (const text of readLines(child.stdout))
                if (text !== '') take(text)
        } catch (thrown) {
            reading?.fail(thrown)
            child.kill()
        }
        alive = false
        const exited = await child.exited
        await stderr.read
        reading?.fail(
            new ExitedClaude(
                lacksAutoMode(stderr.said()) ??
                    `claude exited ${exited} with no result\n${stderr.said()}`,
            ),
        )
    })()
    return {
        async turn(prompt, signal, report) {
            settled = true
            const stop = (): void => {
                settled = false
                child.kill()
            }
            signal.addEventListener('abort', stop, { once: true })
            if (signal.aborted) stop()
            try {
                await new Promise<void>((end, fail) => {
                    reading = { report, end, fail }
                    try {
                        child.stdin.write(
                            `${JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } })}\n`,
                        )
                        void Promise.resolve(child.stdin.flush()).catch(
                            () => {},
                        )
                    } catch {
                        // Its stdin is closed because it is gone.
                        fail(new ExitedClaude('claude exited with no result'))
                    }
                    if (!alive)
                        fail(new ExitedClaude('claude exited with no result'))
                })
            } catch (thrown) {
                if (!signal.aborted) throw thrown
            } finally {
                reading = undefined
                signal.removeEventListener('abort', stop)
            }
        },
        reusable: () => alive && settled && tasks.size === 0 && !child.killed,
        endInput() {
            child.stdin.end()
        },
        endNow() {
            child.kill()
            removeNow()
        },
        async end() {
            child.kill()
            await read
            await remove()
        },
    }
}

/** Whether the call `block` leaves nothing running once it has answered. 44.121. */
function settles(block: { name?: string; input?: unknown }): boolean {
    const name = block.name ?? ''
    if (name.startsWith('mcp__') || SETTLED_TOOLS.has(name)) return true
    return (
        (name === 'Bash' || name === 'Agent') &&
        (block.input as { run_in_background?: unknown } | undefined)
            ?.run_in_background !== true
    )
}

/**
 * Runs `turn` on a Claude Code of its own, ended with it.
 *
 * Throws where Claude Code fails, with what it said.
 */
export async function claudeTurn(
    turn: TurnRequest,
    launch: Launch,
    mcpUrl: string,
    options: ClaudeOptions,
    signal: AbortSignal,
    report: (event: ProviderEvent) => void,
): Promise<void> {
    const claude = await startClaude(launch, mcpUrl, options)
    // 44.30 — a signal exits past the `finally` below, and the directory holds the visitor's configuration.
    signal.addEventListener('abort', claude.endNow, { once: true })
    if (signal.aborted) claude.endNow()
    try {
        const running = claude.turn(turn.prompt, signal, report)
        claude.endInput()
        await running
    } finally {
        signal.removeEventListener('abort', claude.endNow)
        await claude.end()
    }
}

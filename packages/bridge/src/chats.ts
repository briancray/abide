// 44.117 — THE CLAUDE CODES A SITE KEEPS OPEN, one to a chat: each handed the next message of the
// transcript it already holds, so a turn starts no process and reads no history again. One is only ever
// a faster way to the same answer — anything not as it was starts another from the whole transcript.

import type { ProviderEvent } from '@abide/abide/server'

import {
    type ChatRequest,
    type ClaudeOptions,
    type ClaudeProcess,
    claudeTurn,
    ExitedClaude,
    type Launch,
    startClaude,
    type TurnRequest,
} from './claudeTurn.ts'
import { takeFlag, visitorServers } from './grant.ts'

// 44.123 — how long a chat's Claude Code waits for its next message.
const IDLE_MILLISECONDS = 5 * 60_000

type Held = {
    /** What its MCP server is addressed by, whichever turn it is running. */
    id: string
    claude: ClaudeProcess | undefined
    key: string
    /** The turn it ran last. */
    after: string
    busy: boolean
    idle: ReturnType<typeof setTimeout> | undefined
}

export function chats(options: {
    mcpUrl: (id: string) => string
    /** Says which turn the Claude Code addressed by `id` is running, or that it runs none. */
    carry: (id: string, turn: string | undefined) => void
    idleMilliseconds?: number
}): {
    /** Runs `turn` of `chat`, on the Claude Code it keeps where that can be handed it. */
    turn: (
        turn: TurnRequest,
        chat: ChatRequest,
        launch: Launch,
        claude: ClaudeOptions,
        signal: AbortSignal,
        report: (event: ProviderEvent) => void,
    ) => Promise<void>
    close: (chat: string) => void
    closeAll: () => void
} {
    const open = new Map<string, Held>()
    /** Forgets `held`, and ends its Claude Code where no turn is running on it: one that is ends it. */
    const drop = (chat: string, held: Held): void => {
        if (open.get(chat) === held) open.delete(chat)
        clearTimeout(held.idle)
        if (!held.busy) void held.claude?.end()
    }
    return {
        async turn(turn, chat, launch, claude, signal, report) {
            const standing = open.get(chat.id)
            // 44.119, 44.122 — one busy is not waited on, and a budget is a run's, not a message's.
            if (standing?.busy === true || launch.budgeted)
                return claudeTurn(
                    turn,
                    launch,
                    options.mcpUrl(turn.id),
                    claude,
                    signal,
                    report,
                )
            const held: Held = {
                id: crypto.randomUUID(),
                claude: undefined,
                key: '',
                after: '',
                busy: true,
                idle: undefined,
            }
            // Held busy before anything is awaited, so a turn arriving meanwhile finds it so.
            if (standing === undefined) open.set(chat.id, held)
            else {
                standing.busy = true
                clearTimeout(standing.idle)
            }
            let running = standing ?? held
            try {
                const key = JSON.stringify([
                    chat.key,
                    launch.flags,
                    launch.servers,
                    claude.full ? await serversRead(claude.claudeArgs) : null,
                ])
                let reported = false
                const heard = (event: ProviderEvent): void => {
                    reported = true
                    report(event)
                }
                const continued =
                    running.claude?.reusable() === true &&
                    running.key === key &&
                    chat.continues === running.after
                        ? chat.next
                        : undefined
                if (continued !== undefined)
                    try {
                        options.carry(running.id, turn.id)
                        await running.claude?.turn(continued, signal, heard)
                        running.after = turn.id
                        return
                    } catch (thrown) {
                        // Gone between two turns, it ran none of this one.
                        if (!(thrown instanceof ExitedClaude) || reported)
                            throw thrown
                    }
                if (running.claude !== undefined) {
                    // Another Claude Code, under another address: what the last still asks is no turn's.
                    await running.claude.end()
                    options.carry(running.id, undefined)
                    if (open.get(chat.id) === running) open.set(chat.id, held)
                    running = held
                }
                running.key = key
                running.claude = await startClaude(
                    launch,
                    options.mcpUrl(running.id),
                    claude,
                )
                options.carry(running.id, turn.id)
                await running.claude.turn(turn.prompt, signal, report)
                running.after = turn.id
            } finally {
                options.carry(running.id, undefined)
                running.busy = false
                const kept =
                    open.get(chat.id) === running &&
                    running.claude?.reusable() === true
                if (kept) {
                    running.idle = setTimeout(
                        () => drop(chat.id, running),
                        options.idleMilliseconds ?? IDLE_MILLISECONDS,
                    )
                    // Nothing to end early once the process is stopping.
                    running.idle.unref()
                } else drop(chat.id, running)
            }
        },
        close(chat) {
            const held = open.get(chat)
            if (held !== undefined) drop(chat, held)
        },
        closeAll() {
            for (const [chat, held] of [...open]) {
                open.delete(chat)
                clearTimeout(held.idle)
                held.claude?.endNow()
            }
        },
    }
}

/** The servers a `--full` Claude Code would read (44.82), which one kept read as it started. */
async function serversRead(claudeArgs: readonly string[]): Promise<unknown> {
    const sources = takeFlag([...claudeArgs], ['--mcp-config'])
    try {
        return [...(await visitorServers(sources, true))]
    } catch {
        // Unreadable, it is Claude Code's to say, and what it read before is not known to be the same.
        return crypto.randomUUID()
    }
}

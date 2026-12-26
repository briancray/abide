// ONE AGENT OF THIS MACHINE, whichever it is: what it is launched with, the process it is while it
// runs, and what a turn asks of it. Each driver — `claudeTurn.ts`, `codexDriver.ts`, `antigravityDriver.ts` — is a
// `Driver`, and reaches the site and the page by one address alone: the loopback MCP server the bridge
// serves the turn at, whose tools are the site's, with `/permission` beside it asking the page (44.81).

import type { AgentEvent, BridgeConfig } from '@abide/abide/server'

import { type AgentName, AGENTS } from './AGENTS.ts'
import type { Grant } from './grant.ts'

/** What the site asks of one turn: its one message, as Messages API blocks. */
export type TurnRequest = {
    id: string
    prompt: unknown[]
    config: BridgeConfig
    maxTurns: number
    chat?: ChatRequest
}

/**
 * The open chat a turn is of (44.117): what else has to be as it was for its agent to be handed this
 * turn, the turn that agent ran last where the transcript goes on from it, and the message that goes
 * on — the turn's `prompt` being the whole transcript, for an agent that holds none of it.
 */
export type ChatRequest = {
    id: string
    key: string
    continues?: string
    next?: unknown[]
}

/** An agent found on this machine. */
export type InstalledAgent = { name: AgentName; command: string }

/** What every agent of a bridge is run with, and by. */
export type AgentOptions = {
    agent: InstalledAgent
    /** The visitor's options after `--`, or `onAgentArguments`'s. */
    args: string[]
    /** Everything the agent has is given, as by the native app's own bridge. 44.78, 44.82. */
    full: boolean
    say: (line: string) => void
}

/** What a turn's agent is launched with, and whether a budget caps the whole of its run. */
export type Launch = {
    /** The command line, where the agent takes its options there. */
    flags: string[]
    config: BridgeConfig
    grant: Grant
    /** The visitor's `--allowedTools`, approved without asking, for an agent the bridge holds to it. 44.29. */
    allowed?: string[] | undefined
    /** Their `--disallowedTools`, for the same. */
    denied?: string[] | undefined
    /** The servers of each `--mcp-config` they passed, for an agent run full that takes none itself. 44.82. */
    named?: Record<string, unknown>
    maxTurns: number
    budgeted: boolean
}

/** An agent running, handed one message at a time. */
export type AgentProcess = {
    /**
     * Runs `prompt`, reporting each event, until the agent ends it. Throws where it fails, with what
     * it said — an `ExitedAgent` where it exited first. `signal` aborting ends the process.
     */
    turn(
        prompt: unknown[],
        signal: AbortSignal,
        report: (event: AgentEvent) => void,
    ): Promise<void>
    /** Whether it can be handed another: alive, its last turn ended well, and nothing left running. 44.121. */
    reusable(): boolean
    /** Nothing more is asked of it, so it ends with the turn it was handed. */
    endInput(): void
    /** Ends it, its directory removed by the time this returns. */
    endNow(): void
    end(): Promise<void>
}

/** How one agent is run. */
export type Driver = {
    /** How `turn` is launched, each tool it asked for and was not given said. */
    launchOf(turn: TurnRequest, options: AgentOptions): Promise<Launch>
    /** Starts it as `launch` says, its site's MCP server at `mcpUrl`. */
    start(
        launch: Launch,
        mcpUrl: string,
        options: AgentOptions,
    ): Promise<AgentProcess>
}

/** An agent gone before it ended a turn. */
export class ExitedAgent extends Error {}

/**
 * The agents on this machine, in `AGENTS`' order, each where `path` finds its command — the
 * environment's `PATH` as it is now by default, since a native app assigns the login shell's (44.80).
 */
export function installedAgents(
    path: string = Bun.env.PATH ?? '',
): InstalledAgent[] {
    const found: InstalledAgent[] = []
    for (const name of Object.keys(AGENTS) as AgentName[]) {
        const command = Bun.which(AGENTS[name].command, { PATH: path })
        if (command !== null) found.push({ name, command })
    }
    return found
}

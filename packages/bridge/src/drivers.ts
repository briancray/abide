// THE DRIVER OF EACH AGENT, and a turn run on one of its own.

import type { AgentEvent } from '@abide/abide/server'

import type { AgentOptions, Driver, Launch, TurnRequest } from './agent.ts'
import type { AgentName } from './AGENTS.ts'
import { antigravityDriver } from './antigravityDriver.ts'
import { claudeDriver } from './claudeTurn.ts'
import { codexDriver } from './codexDriver.ts'

export const DRIVERS: Record<AgentName, Driver> = {
    claudeCode: claudeDriver,
    codex: codexDriver,
    antigravity: antigravityDriver,
}

/**
 * Runs `turn` on an agent of its own, ended with it.
 *
 * Throws where the agent fails, with what it said.
 */
export async function runTurn(
    turn: TurnRequest,
    launch: Launch,
    mcpUrl: string,
    options: AgentOptions,
    signal: AbortSignal,
    report: (event: AgentEvent) => void,
): Promise<void> {
    const agent = await DRIVERS[options.agent.name].start(
        launch,
        mcpUrl,
        options,
    )
    // 44.30 — a signal exits past the `finally` below, and the directory holds the visitor's configuration.
    signal.addEventListener('abort', agent.endNow, { once: true })
    if (signal.aborted) agent.endNow()
    try {
        // Its input stays open, so it is still running when it is ended: what it started is found by it (44.152).
        await agent.turn(turn.prompt, signal, report)
    } finally {
        signal.removeEventListener('abort', agent.endNow)
        await agent.end()
    }
}

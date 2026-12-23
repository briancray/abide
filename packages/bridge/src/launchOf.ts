import type { AgentOptions, Launch, TurnRequest } from './agent.ts'
import { type AgentName, AGENTS } from './AGENTS.ts'
import { grantFor, takeFlag, withheldNotices } from './grant.ts'

/**
 * How `turn` is launched on an agent that takes no options of Claude Code's: the visitor's options the
 * bridge itself reads — `--tools`, `--mcp-config`, `--allowedTools`, `--disallowedTools` — and no other.
 *
 * Throws where the bridge runs `--full` and an option could have held the agent back: run without it,
 * the agent would be given more than the visitor said. 44.133.
 */
export async function launchOf(
    turn: TurnRequest,
    { agent, args: visitor, full, say }: AgentOptions,
): Promise<Launch> {
    const name: AgentName = agent.name
    const { grant, args } = await grantFor(
        turn.config.tools ?? [],
        visitor,
        full,
        name,
    )
    const allowed = takeFlag(args, ['--allowedTools', '--allowed-tools']) ?? []
    // Said by `grantFor` in a run that is not full, and moot in one that is.
    if (full) {
        takeFlag(args, ['--tools'])
        takeFlag(args, ['--mcp-config'])
    }
    const denied =
        (full
            ? undefined
            : takeFlag(args, ['--disallowedTools', '--disallowed-tools'])) ?? []
    if (args.length > 0) {
        const unread = `${AGENTS[name].label} can’t be run with ${args.join(' ')}, which ${args.length === 1 ? 'is an option' : 'are options'} of Claude Code’s`
        if (full) throw new Error(`${unread}.`)
        say(`${unread}, so it runs without.`)
    }
    if (!full) for (const notice of withheldNotices(grant, name)) say(notice)
    return {
        flags: [],
        config: turn.config,
        grant,
        allowed,
        denied,
        maxTurns: turn.maxTurns,
        budgeted: false,
    }
}

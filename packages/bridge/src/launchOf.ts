import type { AgentOptions, Launch, TurnRequest } from './agent.ts'
import { AGENTS } from './AGENTS.ts'
import { grantFor, takeFlag, visitorServers, withheldNotices } from './grant.ts'

/**
 * How `turn` is launched on an agent that takes no options of Claude Code's: the visitor's options the
 * bridge itself reads — `--tools`, `--mcp-config`, `--allowedTools`, `--disallowedTools` — and no other.
 *
 * Throws where the bridge runs `--full` and an option could have held the agent back: run without it,
 * the agent would be given more than the visitor said. 44.133.
 */
export async function launchOf(
    { config, maxTurns }: TurnRequest,
    { agent: { name }, args: visitor, full, say }: AgentOptions,
): Promise<Launch> {
    const { grant, args, sources } = await grantFor(
        config.tools ?? [],
        visitor,
        full,
        name,
    )
    const allowed = takeFlag(args, ['--allowedTools', '--allowed-tools'])
    const denied = full
        ? undefined
        : takeFlag(args, ['--disallowedTools', '--disallowed-tools'])
    if (args.length > 0) {
        const unread = `${AGENTS[name].label} can’t be run with ${args.join(' ')}, which ${args.length === 1 ? 'is an option' : 'are options'} of Claude Code’s`
        if (full) throw new Error(`${unread}.`)
        say(`${unread}, so it runs without.`)
    }
    if (!full) for (const notice of withheldNotices(grant, name)) say(notice)
    return {
        flags: [],
        config,
        grant,
        allowed,
        denied,
        named:
            full && sources !== undefined
                ? Object.fromEntries(await visitorServers(sources, name, false))
                : {},
        maxTurns,
        budgeted: false,
    }
}

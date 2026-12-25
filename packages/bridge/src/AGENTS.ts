/**
 * The agents a bridge runs, in the order they are offered: what a visitor reads each called, the
 * command that is it, what `--agent` names it, the command that adds it an MCP server,
 * and whether it can be run with some of its own tools and not the rest (44.132).
 */
export const AGENTS = {
    claudeCode: {
        label: 'Claude Code',
        command: 'claude',
        flag: 'claude',
        addServer: 'claude mcp add --scope user',
        givesEach: true,
    },
    codex: {
        label: 'Codex',
        command: 'codex',
        flag: 'codex',
        addServer: 'codex mcp add',
        givesEach: false,
    },
    antigravity: {
        label: 'Antigravity',
        command: 'agy',
        flag: 'antigravity',
        addServer: 'agy mcp add',
        givesEach: false,
    },
} as const

export type AgentName = keyof typeof AGENTS

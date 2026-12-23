/**
 * The agents a bridge runs, in the order they are offered: what a visitor reads each called, the
 * command that is it, what `--agent` names it, and the command that adds it an MCP server.
 */
export const AGENTS = {
    claudeCode: {
        label: 'Claude Code',
        command: 'claude',
        flag: 'claude',
        addServer: 'claude mcp add --scope user',
    },
    codex: {
        label: 'Codex',
        command: 'codex',
        flag: 'codex',
        addServer: 'codex mcp add',
    },
    antigravity: {
        label: 'Antigravity',
        command: 'agy',
        flag: 'antigravity',
        addServer: 'agy mcp add',
    },
} as const

export type AgentName = keyof typeof AGENTS

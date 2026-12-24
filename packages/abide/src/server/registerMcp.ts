import { ranAnyway } from './ran.ts'

/**
 * Adds `executable`'s `mcp` to the user scope of Claude Code's configuration as `name`, through the
 * `claude` at `claude` — Claude Code rewrites that file while it runs, so it is the one to write it.
 * Answers what to tell the person; refuses another server of that name. 38.283.
 */
export async function registerMcp(
    claude: string,
    name: string,
    executable: string,
): Promise<string> {
    const standing = await ranAnyway([claude, 'mcp', 'get', name])
    if (standing.code === 0) {
        if (standing.written.includes(executable))
            return `Claude Code already has \`${name}\`.`
        throw new Error(
            `Claude Code has another MCP server named \`${name}\` — remove it with \`claude mcp remove --scope user ${name}\`, then add again. RULEBOOK 38.283.`,
        )
    }
    const added = await ranAnyway([
        claude,
        'mcp',
        'add',
        '--scope',
        'user',
        name,
        '--',
        executable,
        'mcp',
    ])
    if (added.code !== 0)
        throw new Error(
            `claude mcp add refused: ${(added.said || added.written).trim()}`,
        )
    return `Added \`${name}\` to Claude Code: every session has this app's tools, and calls them as whoever the app is signed in as.`
}

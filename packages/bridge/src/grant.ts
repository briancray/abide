// WHAT A SITE IS GIVEN OF THIS MACHINE (44.29, 44.58): the tools it asked for that the visitor granted —
// built-in ones by name, an MCP server's as `mcp__<server>__<tool>`, or all of a server's as
// `mcp__<server>` — and of those, the MCP tools whose server the visitor's own agent is configured with. A site names tools and never a server: a server is a command this machine runs.

import { type AgentName, AGENTS } from './AGENTS.ts'
import { messageOf } from './messageOf.ts'
import { pluginServers } from './pluginServers.ts'

/** What an agent names the MCP server the bridge relays to the site, and so the prefix on each of its tools. */
export const SERVER_NAME = 'app'

/**
 * What Claude Code names the MCP server the bridge answers itself, whose one tool is asked each
 * permission prompt — hidden from the model, which never sees a `--permission-prompt-tool`. 44.81.
 */
export const PERMISSION_SERVER = 'abide_bridge'

/** The tool Claude Code asks the person a question with, whose answer goes back in its input. 44.129. */
export const QUESTION_TOOL = 'AskUserQuestion'

/** What `asked` is given, and why each tool it is not given is not. */
export type Grant = {
    /** Built-in tools, as Claude Code's `--tools` names them. */
    builtIn: string[]
    /** MCP tools, as `--allowedTools` names them. */
    mcp: string[]
    /** The visitor's servers those MCP tools are of, as an MCP config's `mcpServers` holds them. */
    servers: Record<string, unknown>
    /** Asked for and not granted. */
    ungranted: string[]
    /** Granted, of a server the visitor's configuration does not hold. */
    unserved: string[]
    /** Built-in, and of an agent that gives all of its own or none. 44.132. */
    allOrNone: string[]
}

/**
 * The values the visitor gave a flag by any of its `spellings` — `--flag a b`, `--flag a,b` or
 * `--flag=a` — taken out of `args`, or `undefined` where they never gave it.
 */
export function takeFlag(
    args: string[],
    spellings: string[],
): string[] | undefined {
    let values: string[] | undefined
    for (let index = 0; index < args.length;) {
        const arg = args[index] as string
        const [flag, inline] = arg.split(/=(.*)/s) as [string, string?]
        if (!spellings.includes(flag)) {
            index++
            continue
        }
        values ??= []
        if (inline !== undefined) {
            values.push(inline)
            args.splice(index, 1)
        } else {
            let end = index + 1
            while (end < args.length && !(args[end] as string).startsWith('-'))
                end++
            values.push(...args.slice(index + 1, end))
            args.splice(index, end - index)
        }
    }
    return values
}

/** The tools the visitor granted, each `--tools` value split on commas and spaces. */
function grantedOf(values: readonly string[] | undefined): Set<string> {
    const granted = new Set<string>()
    for (const value of values ?? [])
        for (const tool of value.split(/[\s,]+/))
            if (tool !== '') granted.add(tool)
    return granted
}

/** The server an MCP tool name is of — `calendar` for `mcp__calendar__meetings` or `mcp__calendar` — or `undefined` for a built-in. */
export function serverOf(tool: string): string | undefined {
    if (!tool.startsWith('mcp__')) return undefined
    const rest = tool.slice('mcp__'.length)
    const end = rest.indexOf('__')
    return end === -1 ? rest : rest.slice(0, end)
}

/** A name as an agent writes it into an MCP tool's: a server's, and as Antigravity does, the tool's. */
export function toolNameOf(name: string): string {
    return name.replace(/[^A-Za-z0-9_-]/g, '_')
}

/** A directory of the visitor's home, or the one `variable` names in its place. */
export function homeDirectory(
    variable: string | undefined,
    underHome: string,
): string {
    const named = variable === undefined ? undefined : Bun.env[variable]
    return named === undefined || named === ''
        ? `${Bun.env.HOME ?? Bun.env.USERPROFILE ?? ''}${underHome}`
        : named
}

/** An MCP server as Codex or Antigravity writes one, beside the fields an MCP config names alike. */
type NamedServer = Record<string, unknown> & {
    url?: string
    serverUrl?: string
    enabled?: boolean
    disabled?: boolean
    headers?: Record<string, string>
    http_headers?: Record<string, string>
    env_http_headers?: Record<string, string>
    bearer_token_env_var?: string
}

/** `servers` as an MCP config's `mcpServers` holds them, each the visitor turned off left out. */
function asMcpServers(
    servers: Record<string, NamedServer>,
): Record<string, unknown> {
    const configured: Record<string, unknown> = {}
    for (const [name, server] of Object.entries(servers)) {
        if (server.enabled === false || server.disabled === true) continue
        const url = server.serverUrl ?? server.url
        if (url === undefined) {
            const { command, args, env } = server
            configured[name] = { type: 'stdio', command, args, env }
            continue
        }
        const headers = { ...server.headers, ...server.http_headers }
        for (const [header, variable] of Object.entries(
            server.env_http_headers ?? {},
        ))
            headers[header] = Bun.env[variable] ?? ''
        if (server.bearer_token_env_var !== undefined)
            headers.authorization = `Bearer ${Bun.env[server.bearer_token_env_var] ?? ''}`
        configured[name] = { type: 'http', url, headers }
    }
    return configured
}

/** The MCP servers each agent holds for the visitor wherever it runs, as an MCP config's `mcpServers`. */
const USER_SERVERS: Record<AgentName, () => Promise<Record<string, unknown>>> =
    {
        claudeCode: async () => {
            const directory = homeDirectory('CLAUDE_CONFIG_DIR', '/.claude')
            const servers = await pluginServers(directory)
            try {
                // What `claude mcp add --scope user` writes, beside that directory where none is named.
                const { mcpServers } = await Bun.file(
                    `${homeDirectory('CLAUDE_CONFIG_DIR', '')}/.claude.json`,
                ).json()
                Object.assign(servers, mcpServers)
            } catch {}
            return servers
        },
        codex: async () => {
            const { mcp_servers } = Bun.TOML.parse(
                await Bun.file(
                    `${homeDirectory('CODEX_HOME', '/.codex')}/config.toml`,
                ).text(),
            ) as { mcp_servers?: Record<string, NamedServer> }
            return asMcpServers(mcp_servers ?? {})
        },
        antigravity: async () => {
            const { mcpServers } = (await Bun.file(
                `${homeDirectory(undefined, '/.gemini')}/config/mcp_config.json`,
            ).json()) as { mcpServers?: Record<string, NamedServer> }
            return asMcpServers(mcpServers ?? {})
        },
    }

/**
 * The MCP servers the visitor's `agent` is configured with, by the name its tools carry: those of each
 * `--mcp-config` they passed — a file, or JSON written out — and the user scope of the agent's own
 * configuration, a Claude Code's enabled plugins' servers among them, where `userScope` says, by
 * default where they passed none. Read each time, so a server added since is found. 44.58.
 *
 * Throws where a source they named cannot be read.
 */
export async function visitorServers(
    sources: string[] | undefined,
    agent: AgentName,
    userScope: boolean = sources === undefined,
): Promise<Map<string, unknown>> {
    const servers = new Map<string, unknown>()
    const read: { mcpServers?: Record<string, unknown> }[] = []
    if (userScope) {
        // An agent rewrites this file while it runs, so a read caught mid-write is no servers rather
        // than a failed turn — the visitor named no source to be told about.
        try {
            read.push({ mcpServers: await USER_SERVERS[agent]() })
        } catch {}
    }
    if (sources !== undefined)
        for (const source of sources) {
            const written = source.trim()
            try {
                read.push(
                    written.startsWith('{')
                        ? JSON.parse(written)
                        : await Bun.file(written).json(),
                )
            } catch (thrown) {
                throw new Error(
                    `The --mcp-config ${source} could not be read: ${messageOf(thrown)}`,
                )
            }
        }
    for (const configuration of read)
        for (const [name, server] of Object.entries(
            configuration.mcpServers ?? {},
        ))
            servers.set(toolNameOf(name), server)
    // The bridge's own servers are never one of the visitor's.
    servers.delete(SERVER_NAME)
    servers.delete(PERMISSION_SERVER)
    return servers
}

/**
 * What a site asking for `asked` is given by a visitor who granted `granted` and is configured with `configured`,
 * whose agent `givesEach` of its own tools apart from the rest or gives none. 44.29, 44.132.
 */
export function grantOf(
    asked: readonly string[],
    granted: ReadonlySet<string>,
    configured: ReadonlyMap<string, unknown>,
    givesEach: boolean,
): Grant {
    const grant: Grant = {
        builtIn: [],
        mcp: [],
        servers: {},
        ungranted: [],
        unserved: [],
        allOrNone: [],
    }
    for (const tool of asked) {
        const server = serverOf(tool)
        if (server === undefined) {
            if (!granted.has(tool)) grant.ungranted.push(tool)
            else if (givesEach) grant.builtIn.push(tool)
            else grant.allOrNone.push(tool)
            continue
        }
        if (!granted.has(tool) && !granted.has(`mcp__${server}`)) {
            grant.ungranted.push(tool)
            continue
        }
        const configuration = configured.get(server)
        if (configuration === undefined) {
            grant.unserved.push(tool)
            continue
        }
        grant.mcp.push(tool)
        grant.servers[server] = configuration
    }
    return grant
}

/**
 * What a site asking for `asked` is given by a visitor who passed `visitorArgs` — every tool asked, where
 * the bridge runs `full` (44.82) — beside those args with `--tools` and `--mcp-config` taken out, and
 * what each `--mcp-config` named. The visitor's servers are read only where an MCP tool is asked.
 *
 * Throws where an `--mcp-config` they named cannot be read, unless `unreadable` is given: then that is
 * said to it, and the grant is of no server.
 */
export async function grantFor(
    asked: readonly string[],
    visitorArgs: readonly string[],
    full: boolean,
    agent: AgentName,
    unreadable?: (message: string) => void,
): Promise<{
    grant: Grant
    args: string[]
    sources: string[] | undefined
}> {
    const args = [...visitorArgs]
    const given = takeFlag(args, ['--tools'])
    const granted = grantedOf(full ? asked : given)
    const sources = takeFlag(args, ['--mcp-config'])
    let asksMcp = false
    for (const tool of asked) if (serverOf(tool) !== undefined) asksMcp = true
    let configured = new Map<string, unknown>()
    if (asksMcp)
        try {
            // 44.58 — run full, the turn reads the user scope beside each `--mcp-config` (44.82).
            configured = await visitorServers(
                sources,
                agent,
                full || sources === undefined,
            )
        } catch (thrown) {
            if (unreadable === undefined) throw thrown
            unreadable(messageOf(thrown))
        }
    return {
        grant: grantOf(
            asked,
            granted,
            configured,
            // Run full, an agent has every tool of its own.
            full || AGENTS[agent].givesEach,
        ),
        args,
        sources,
    }
}

/** The servers `unserved` tools are of, as one list to name in a sentence. */
export function serversNamed(unserved: readonly string[]): string {
    const servers = new Set<string>()
    for (const tool of unserved) servers.add(serverOf(tool) as string)
    return [...servers].join(', ')
}

/** What the bridge says of each tool `grant` withholds, a line per reason. */
export function withheldNotices(grant: Grant, agent: AgentName): string[] {
    const { label, addServer } = AGENTS[agent]
    const notices: string[] = []
    if (grant.ungranted.length > 0)
        notices.push(
            `The site asked for ${grant.ungranted.join(', ')}, which this bridge wasn’t given. Add \`-- --tools ${grant.ungranted.join(',')}\` to allow it.`,
        )
    if (grant.unserved.length > 0)
        notices.push(
            `The site asked for ${grant.unserved.join(', ')}, but your ${label} has no ${serversNamed(grant.unserved)} MCP server. Add it with \`${addServer}\`.`,
        )
    if (grant.allOrNone.length > 0)
        notices.push(
            `The site asked for ${grant.allOrNone.join(', ')}, and ${label} can’t be given some of its own tools without the rest. Use Claude Code for this site, or add \`--full\`.`,
        )
    return notices
}

/** The tools `grant` withholds, for whichever reason. 44.60. */
export function withheld(grant: Grant): string[] {
    return [...grant.ungranted, ...grant.unserved, ...grant.allOrNone]
}

/** Whether `values` of a tools flag name `tool` of `server`, the server's every tool, or the server. */
export function namesTool(
    values: readonly string[] | undefined,
    tool: string,
    server: string,
): boolean {
    const named = grantedOf(values)
    return (
        named.has(tool) ||
        named.has(`mcp__${server}`) ||
        named.has(`mcp__${server}__*`)
    )
}

/**
 * How a call of `tool` reaches this machine for a visitor who passed `visitorArgs` — the server it is
 * of, that server's configuration and the tool's name on it — or why it is refused: it is not an MCP
 * tool, a turn whose `tools` named it alone would not be given it (44.29), or the visitor's
 * `--disallowedTools` names it. 44.94.
 *
 * Throws where an `--mcp-config` they named cannot be read.
 */
export async function callGrant(
    tool: string,
    visitorArgs: readonly string[],
    full: boolean,
    agent: AgentName,
): Promise<
    | {
          server: string
          configuration: unknown
          name: string
          refused: undefined
      }
    | { refused: string }
> {
    const server = serverOf(tool)
    const prefix = `mcp__${server}__`
    if (
        server === undefined ||
        !tool.startsWith(prefix) ||
        tool.length === prefix.length
    )
        return {
            refused: `A call is of one MCP tool, named mcp__<server>__<tool>, and ${tool} is not one.`,
        }
    const { grant, args } = await grantFor([tool], visitorArgs, full, agent)
    if (grant.mcp.length === 0)
        return { refused: withheldNotices(grant, agent).join(' ') }
    const denied = takeFlag(args, ['--disallowedTools', '--disallowed-tools'])
    if (namesTool(denied, tool, server))
        return {
            refused: `The site called ${tool}, which this bridge’s --disallowedTools names.`,
        }
    // 44.94 — the grant is the visitor's consent, and nothing past it asks: a turn's prompt is the
    // site's to answer (44.83), and a call is already the site's own choice of tool and input.
    return {
        server,
        configuration: grant.servers[server],
        name: tool.slice(prefix.length),
        refused: undefined,
    }
}

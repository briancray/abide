// THE MCP SERVERS THE VISITOR'S CLAUDE CODE PLUGINS BRING (44.58), found where Claude Code keeps them:
// what is installed in `plugins/installed_plugins.json`, what is enabled in `settings.json`, and each
// plugin's servers in its `.mcp.json` or its manifest's `mcpServers`.
//
// CLAUDE CODE'S OWN FILES, AND NO CONTRACT OF OURS: read as 2.1.352 writes them, and anything read
// otherwise is no server here, which leaves its tools to a turn as though no plugin had brought them.

type Installed = {
    plugins?: Record<string, { scope?: string; installPath?: string }[]>
}
type Servers = Record<string, unknown>

/** The JSON object at `path`, or `undefined` where there is none to read. */
async function objectAt(
    path: string,
): Promise<Record<string, unknown> | undefined> {
    try {
        const read: unknown = await Bun.file(path).json()
        return read !== null && typeof read === 'object' && !Array.isArray(read)
            ? (read as Record<string, unknown>)
            : undefined
    } catch {
        return undefined
    }
}

/** An MCP file's servers, under `mcpServers` or written bare, as a plugin's may be. */
function serversOf(written: Record<string, unknown> | undefined): Servers {
    return (written?.mcpServers ?? written ?? {}) as Servers
}

/** The servers the plugin installed at `root` brings, by the name it gives each. */
async function broughtBy(root: string): Promise<Servers> {
    const manifest = await objectAt(`${root}/.claude-plugin/plugin.json`)
    const servers = { ...serversOf(await objectAt(`${root}/.mcp.json`)) }
    const declared = manifest?.mcpServers
    for (const each of Array.isArray(declared) ? declared : [declared])
        if (typeof each === 'string')
            Object.assign(servers, serversOf(await objectAt(`${root}/${each}`)))
        else if (each !== null && typeof each === 'object')
            Object.assign(servers, each)
    return servers
}

/**
 * `written` with each `${NAME}` and `${NAME:-otherwise}` in its text read from `variables`, as Claude
 * Code reads a server's configuration, a name found nowhere put in `unknown`.
 */
function filled(
    written: unknown,
    variables: Record<string, string | undefined>,
    unknown: Set<string>,
): unknown {
    if (typeof written === 'string')
        return written.replace(
            /\$\{([^}:]+)(?::-([^}]*))?\}/g,
            (whole, name: string, otherwise: string | undefined) => {
                const value = variables[name] ?? otherwise
                if (value === undefined) unknown.add(name)
                return value ?? whole
            },
        )
    if (Array.isArray(written))
        return written.map((each) => filled(each, variables, unknown))
    if (written === null || typeof written !== 'object') return written
    const object: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(written))
        // A shell command reads its own variables, so one unknown here may be known to it.
        object[key] = filled(
            value,
            variables,
            key === 'headersHelper' ? new Set() : unknown,
        )
    return object
}

/**
 * The servers of each plugin installed and enabled in the user scope of the Claude Code configuration
 * in `directory`, named as Claude Code names a plugin's: `plugin_<plugin>_<server>`.
 *
 * One whose configuration names a value only Claude Code holds — a plugin's own option — is left out.
 */
export async function pluginServers(directory: string): Promise<Servers> {
    const found: Servers = {}
    const [settings, installed] = await Promise.all([
        objectAt(`${directory}/settings.json`),
        objectAt(`${directory}/plugins/installed_plugins.json`),
    ])
    const enabled = (settings?.enabledPlugins ?? {}) as Record<string, unknown>
    const plugins = (installed as Installed | undefined)?.plugins ?? {}
    for (const [id, installs] of Object.entries(plugins)) {
        if (enabled[id] !== true || !Array.isArray(installs)) continue
        const root = installs.find((each) => each.scope === 'user')?.installPath
        if (root === undefined) continue
        const plugin = id.slice(0, id.lastIndexOf('@'))
        const own = {
            CLAUDE_PLUGIN_ROOT: root,
            CLAUDE_PLUGIN_DATA: `${directory}/plugins/data/${id.replace(/[^A-Za-z0-9_-]/g, '-')}`,
        }
        for (const [name, written] of Object.entries(await broughtBy(root))) {
            if (written === null || typeof written !== 'object') continue
            const unknown = new Set<string>()
            const server = filled(
                written,
                { ...Bun.env, ...own },
                unknown,
            ) as Record<string, unknown>
            if (unknown.size !== 0) continue
            found[`plugin_${plugin}_${name}`] =
                server.command === undefined
                    ? server
                    : { ...server, env: { ...own, ...(server.env as object) } }
        }
    }
    return found
}

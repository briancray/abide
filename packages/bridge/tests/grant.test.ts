// 44.58 — WHERE A BRIDGE FINDS THE VISITOR'S MCP SERVERS: each `--mcp-config` they passed after `--`, and
// the user scope of their Claude Code configuration where they passed none or the bridge runs `--full`,
// which reads every server `claude` would (44.82) — their plugins' among them.

import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs' // bun has no temporary directory of its own
import { tmpdir } from 'node:os' // nor the system's temporary directory

import { grantFor, visitorServers } from '../src/grant.ts'

const directory = mkdtempSync(`${tmpdir()}/grant-`)
afterAll(() => rmSync(directory, { recursive: true, force: true }))
const passed = `${directory}/passed.json`
await Bun.write(
    passed,
    JSON.stringify({ mcpServers: { notes: { command: 'notes' } } }),
)
await Bun.write(
    `${directory}/.claude.json`,
    JSON.stringify({ mcpServers: { calendar: { command: 'calendar' } } }),
)

const ASKED = ['mcp__calendar__meetings', 'mcp__notes__read']

async function grantedWith(
    full: boolean,
): Promise<{ mcp: string[]; unserved: string[] }> {
    const kept = Bun.env.CLAUDE_CONFIG_DIR
    Bun.env.CLAUDE_CONFIG_DIR = directory
    try {
        const { grant } = await grantFor(
            ASKED,
            ['--tools', ASKED.join(','), '--mcp-config', passed],
            full,
            'claudeCode',
        )
        return { mcp: grant.mcp, unserved: grant.unserved }
    } finally {
        if (kept === undefined) delete Bun.env.CLAUDE_CONFIG_DIR
        else Bun.env.CLAUDE_CONFIG_DIR = kept
    }
}

// THE REVERT: read only the `--mcp-config` a full bridge was passed in `grantFor`; the calendar tool,
// which the full turn can use, reads `unserved`.
test('a full bridge passed an --mcp-config finds the user scope too — 44.58, 44.82', async () => {
    expect(await grantedWith(true)).toEqual({ mcp: ASKED, unserved: [] })
})

test('a bridge passed an --mcp-config, not full, finds that config alone — 44.58', async () => {
    expect(await grantedWith(false)).toEqual({
        mcp: ['mcp__notes__read'],
        unserved: ['mcp__calendar__meetings'],
    })
})

/** A plugin installed in the user scope, holding `files` below its root. */
async function plugin(
    name: string,
    files: Record<string, unknown>,
): Promise<[string, unknown]> {
    const installPath = `${directory}/plugins/cache/${name}`
    for (const [path, content] of Object.entries(files))
        await Bun.write(`${installPath}/${path}`, JSON.stringify(content))
    return [`${name}@market`, [{ scope: 'user', installPath }]]
}

// THE REVERT: drop `pluginServers` from `visitorServers`, and none of them is found. Read a plugin
// whatever `enabledPlugins` says, and `off` is; keep a server naming a value nothing holds, and
// `keyed` is.
test('an enabled plugin’s servers are found, named and filled in as Claude Code has them — 44.58', async () => {
    const plugins = Object.fromEntries([
        await plugin('wrapped', {
            '.mcp.json': {
                mcpServers: {
                    'the notes': {
                        command: '${CLAUDE_PLUGIN_ROOT}/notes',
                        args: ['--day', '${GRANT_TEST_DAY:-monday}'],
                    },
                },
            },
        }),
        await plugin('bare', {
            '.mcp.json': { api: { type: 'http', url: 'https://example.com' } },
        }),
        await plugin('manifest', {
            '.claude-plugin/plugin.json': { mcpServers: './servers.json' },
            'servers.json': { mcpServers: { told: { command: 'told' } } },
        }),
        await plugin('keyed', {
            '.mcp.json': {
                api: {
                    type: 'http',
                    url: 'https://example.com',
                    headers: { authorization: '${user_config.key}' },
                },
            },
        }),
        await plugin('off', { '.mcp.json': { api: { command: 'off' } } }),
    ])
    await Bun.write(
        `${directory}/plugins/installed_plugins.json`,
        JSON.stringify({ version: 2, plugins }),
    )
    await Bun.write(
        `${directory}/settings.json`,
        JSON.stringify({
            enabledPlugins: {
                'wrapped@market': true,
                'bare@market': true,
                'manifest@market': true,
                'keyed@market': true,
                'off@market': false,
            },
        }),
    )
    const kept = Bun.env.CLAUDE_CONFIG_DIR
    Bun.env.CLAUDE_CONFIG_DIR = directory
    try {
        const servers = await visitorServers(undefined, 'claudeCode')
        expect([...servers.keys()].sort()).toEqual([
            'calendar',
            'plugin_bare_api',
            'plugin_manifest_told',
            'plugin_wrapped_the_notes',
        ])
        const root = `${directory}/plugins/cache/wrapped`
        expect(servers.get('plugin_wrapped_the_notes')).toEqual({
            command: `${root}/notes`,
            args: ['--day', 'monday'],
            env: {
                CLAUDE_PLUGIN_ROOT: root,
                CLAUDE_PLUGIN_DATA: `${directory}/plugins/data/wrapped-market`,
            },
        })
        // An `--mcp-config` passed is all a bridge not run full reads.
        expect([
            ...(await visitorServers([passed], 'claudeCode')).keys(),
        ]).toEqual(['notes'])
    } finally {
        if (kept === undefined) delete Bun.env.CLAUDE_CONFIG_DIR
        else Bun.env.CLAUDE_CONFIG_DIR = kept
    }
})

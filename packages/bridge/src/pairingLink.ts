// A PAIRING AS A LINK: what a site shows beside its command (44.40), opened by the handler
// `abide-bridge install` registers. It carries what the command does — the site, the code, the bridge
// release that speaks the site's relay, the tools of this machine it asks for and whether it asks for
// all of them (44.85), and the one agent it pairs where the site names one (44.140) — and nothing more,
// and the handler asks the visitor before it runs one (44.42).

import { type AgentName, AGENTS } from './AGENTS.ts'
import { PAIRING_SCHEME } from './PAIRING_SCHEME.ts'

/** One pairing a link asks for. */
export type Pairing = {
    site: string
    code: string
    version: string
    tools: string[]
    /** The site asks for everything the visitor's agent has, as `--full` gives it. 44.85. */
    full: boolean
    /** The visitor asked, at the page, to pick the agent again. 44.131. */
    choose: boolean
    /** The bridge release it names runs Codex and Antigravity too. 44.136. */
    agents: boolean
    /** The one agent the site pairs, whichever others are installed. 44.140. */
    agent: AgentName | undefined
}

// A release on npm, never a range, a tag or a path: the version is laid into `bun x`'s package spec.
const RELEASE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
// abide's codes are base64url.
const CODE = /^[\w-]+$/
// A tool as the bridge's `--tools` names one: a built-in, `WebSearch`, or an MCP server's,
// `mcp__calendar__meetings`, or all of one server's, `mcp__calendar` (44.29).
const TOOL = /^(?:[A-Za-z][A-Za-z0-9]*|mcp__[A-Za-z0-9_-]+)$/
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * The pairing `link` asks for, or `undefined` where it is not one this bridge opens: another scheme,
 * a site that is neither https nor loopback, or any part that would be read as more than it is. 44.41.
 */
export function pairingOf(link: string): Pairing | undefined {
    let url: URL
    try {
        url = new URL(link)
    } catch {
        return undefined
    }
    if (url.protocol !== `${PAIRING_SCHEME}:` || url.host !== 'pair')
        return undefined
    const site = url.searchParams.get('site') ?? ''
    const code = url.searchParams.get('code') ?? ''
    const version = url.searchParams.get('version') ?? ''
    const full = url.searchParams.get('full')
    const flag = url.searchParams.get('agent')
    let agent: AgentName | undefined
    if (flag !== null) {
        for (const name of Object.keys(AGENTS) as AgentName[])
            if (AGENTS[name].flag === flag) agent = name
        if (agent === undefined) return undefined
    }
    const tools = (url.searchParams.get('tools') ?? '')
        .split(',')
        .filter((tool) => tool !== '')
    let siteUrl: URL
    try {
        siteUrl = new URL(site)
    } catch {
        return undefined
    }
    const secure =
        siteUrl.protocol === 'https:' ||
        (siteUrl.protocol === 'http:' && LOOPBACK.has(siteUrl.hostname))
    if (
        !secure ||
        siteUrl.username !== '' ||
        siteUrl.password !== '' ||
        siteUrl.search !== '' ||
        siteUrl.hash !== '' ||
        !CODE.test(code) ||
        !RELEASE.test(version) ||
        (full !== null && full !== '1')
    )
        return undefined
    for (const tool of tools) if (!TOOL.test(tool)) return undefined
    return {
        site: siteOf(siteUrl),
        code,
        version,
        tools,
        full: full === '1',
        // Only ever one more question, so nothing it could be is refused.
        choose: url.searchParams.has('choose'),
        agents: url.searchParams.has('agents'),
        agent,
    }
}

/** A site as the bridge keeps it: its origin and path, with no trailing slash. */
export function siteOf(url: URL): string {
    return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
}

/** A site as a person reads it: `siteOf`'s, with no scheme. */
export function withoutScheme(site: string): string {
    return site.slice(site.indexOf('://') + 3)
}

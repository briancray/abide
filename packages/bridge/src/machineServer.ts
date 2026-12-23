// THE VISITOR'S OWN MCP TOOLS, FOR AN AGENT RUN WITH NONE OF THEIR CONFIGURATION (44.29): the bridge opens
// each server itself, as it does for a call with no model (44.95), and serves the granted tools alone on
// a loopback address of their own. The page is asked before each call the visitor did not approve ahead.

import type { Launch } from './agent.ts'
import { namesTool, serverOf } from './grant.ts'
import { messageOf } from './messageOf.ts'
import { type OpenServer, openServer } from './openServer.ts'
import { allowedByPage, type ListedTool } from './siteServer.ts'

/** What the agents know the server by. */
export const MACHINE_SERVER = 'machine'

/** The granted tool a machine server's tool `name` is, as a site names it. */
export function grantedName(name: string): string {
    return `mcp__${name}`
}

/**
 * Serves the visitor's tools `launch` grants — `mcp__<server>__<tool>`, or all of `mcp__<server>` —
 * each listed as `<server>__<tool>`, until `close`: none `launch` denies, each it allows run unasked,
 * and any other asked of the page through the turn at `mcpUrl`.
 */
export function machineServer(
    { grant: { mcp, servers }, allowed, denied }: Launch,
    mcpUrl: string,
): { url: string; close: () => void } {
    const life = new AbortController()
    const secret = crypto.randomUUID()
    const opening = new Map<string, Promise<OpenServer>>()
    const opened = (server: string): Promise<OpenServer> => {
        let open = opening.get(server)
        if (open === undefined) {
            open = openServer(server, servers[server], life.signal)
            opening.set(server, open)
            open.catch(() => opening.delete(server))
        }
        return open
    }
    const isGranted = (server: string, tool: string): boolean =>
        namesTool(mcp, `mcp__${server}__${tool}`, server) &&
        !namesTool(denied, `mcp__${server}__${tool}`, server)
    const listed = async (): Promise<ListedTool[]> => {
        const tools: ListedTool[] = []
        await Promise.all(
            Object.keys(servers).map(async (server) => {
                // A server that will not start has no tools, as Claude Code goes on without one.
                const offered = await opened(server)
                    .then((open) => open.list(life.signal))
                    .catch(() => [])
                for (const tool of offered)
                    if (isGranted(server, tool.name))
                        tools.push({ ...tool, name: `${server}__${tool.name}` })
            }),
        )
        return tools
    }
    const called = async (name: string, input: unknown): Promise<unknown> => {
        const granted = grantedName(name)
        const server = serverOf(granted) ?? ''
        const tool = name.slice(server.length + 2)
        const failed = (text: string): unknown => ({
            content: [{ type: 'text', text }],
            isError: true,
        })
        if (!(server in servers) || !isGranted(server, tool))
            return failed(`${granted} was not given to this site.`)
        if (
            !namesTool(allowed, granted, server) &&
            !(await allowedByPage(mcpUrl, granted, input))
        )
            return failed('The person at the page said no.')
        try {
            return await (await opened(server)).call(tool, input, life.signal)
        } catch (thrown) {
            return failed(messageOf(thrown))
        }
    }
    const served = Bun.serve({
        hostname: '127.0.0.1',
        port: 0,
        idleTimeout: 0,
        async fetch(request) {
            if (new URL(request.url).pathname !== `/${secret}`)
                return new Response(null, { status: 404 })
            if (request.method !== 'POST')
                return new Response(null, {
                    status: 405,
                    headers: { allow: 'POST' },
                })
            const { id, method, params } = (await request.json()) as {
                id?: number | string
                method: string
                params?: {
                    protocolVersion?: string
                    name?: string
                    arguments?: unknown
                }
            }
            if (id === undefined) return new Response(null, { status: 202 })
            let result: unknown = {}
            if (method === 'initialize')
                result = {
                    protocolVersion: params?.protocolVersion,
                    capabilities: { tools: {} },
                    serverInfo: { name: MACHINE_SERVER, version: '1' },
                }
            else if (method === 'tools/list') result = { tools: await listed() }
            else if (method === 'tools/call')
                result = await called(params?.name ?? '', params?.arguments)
            return Response.json({ jsonrpc: '2.0', id, result })
        },
    })
    return {
        url: `http://127.0.0.1:${served.port}/${secret}`,
        close() {
            life.abort()
            void served.stop(true)
        },
    }
}

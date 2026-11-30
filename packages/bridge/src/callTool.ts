// ONE MCP TOOL OF THIS MACHINE, CALLED WITH NO MODEL (44.95): the server as 44.58 finds it is started
// for the one call and ended with it.

import type { ToolAnswer } from '@abide/abide/server'

import { openServer } from './openServer.ts'

/**
 * What `tool` of the server named `name`, run as `configured`, answered `input`.
 *
 * Throws where the server cannot be started or reached, or fails the protocol before the call, and a
 * `SentCall` where it was sent the call and may have run it (44.107).
 */
export async function callTool(
    name: string,
    configured: unknown,
    tool: string,
    input: unknown,
    signal: AbortSignal,
): Promise<ToolAnswer> {
    const server = await openServer(name, configured, signal)
    try {
        return await server.call(tool, input, signal)
    } finally {
        await server.close()
    }
}

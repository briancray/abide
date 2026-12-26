// WHAT AN AGENT ASKS THE BRIDGE ON THE AGENT'S BEHALF: a driver whose agent is not handed the turn's MCP
// server, or the permission server beside it, asks each here as one handed them would.

import type { ToolAnswer } from '@abide/abide/server'

import { failedAnswer } from './failedAnswer.ts'
import { messageOf } from './messageOf.ts'

/** A tool as an MCP server lists it. */
export type ListedTool = {
    name: string
    description?: string
    inputSchema: unknown
}

async function asked(
    url: string,
    method: string,
    params: unknown,
): Promise<unknown> {
    const answer = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        // 44.24 — the bridge's own deadline bounds it, where bun's would cut it at five minutes.
        timeout: false,
    } as RequestInit)
    if (!answer.ok) throw new Error('The turn ended.')
    const { result, error } = (await answer.json()) as {
        result?: unknown
        error?: { message?: string }
    }
    if (error !== undefined) throw new Error(error.message ?? 'failed')
    return result
}

/** Every tool the MCP server at `url` lists. */
export async function toolsAt(url: string): Promise<ListedTool[]> {
    const { tools } = (await asked(url, 'tools/list', {})) as {
        tools?: ListedTool[]
    }
    return tools ?? []
}

/** What the tool `name` of the MCP server at `url` answered: a call that could not be made is a failed one. */
export async function calledAt(
    url: string,
    name: string,
    input: unknown,
): Promise<ToolAnswer> {
    try {
        const { content, isError } = (await asked(url, 'tools/call', {
            name,
            arguments: input ?? {},
        })) as Partial<ToolAnswer>
        return { content: content ?? [], isError: isError === true }
    } catch (thrown) {
        return failedAnswer(messageOf(thrown))
    }
}

/** Whether the page allows `name` to run with `input`, asked through the turn at `mcpUrl`. 44.81. */
export async function allowedByPage(
    mcpUrl: string,
    name: string,
    input: unknown,
): Promise<boolean> {
    const { content } = await calledAt(`${mcpUrl}/permission`, 'ask', {
        tool_name: name,
        input,
    })
    const [said] = content
    if (said?.type !== 'text') return false
    try {
        return (
            (JSON.parse(said.text) as { behavior?: string }).behavior ===
            'allow'
        )
    } catch {
        return false
    }
}

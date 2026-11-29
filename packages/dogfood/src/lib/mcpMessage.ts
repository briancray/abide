/** One JSON-RPC message to an app's MCP endpoint, as a model's client posts it, printed for an `Exchange`. */
export function mcpMessage(
    method: string,
    params: Record<string, unknown>,
): string {
    return JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }, null, 2)
}

/** A model's client calling one tool, as the JSON-RPC body it posts. */
export function toolCall(
    name: string,
    args: Record<string, unknown> = {},
): string {
    return mcpMessage('tools/call', { name, arguments: args })
}

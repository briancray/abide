/**
 * The MCP revision a request naming its own version is answered at (20.25): each request whole, with no
 * handshake before it.
 */
export const MCP_PROTOCOL_VERSION = '2026-07-28'

/**
 * The revisions a client opening with `initialize` is answered at, newest first: `/__abide/mcp`'s, and
 * the one a paired bridge's agent reaches through the relay (20.26, 44.17).
 */
export const MCP_HANDSHAKE_VERSIONS: readonly string[] = [
    '2025-11-25',
    '2025-06-18',
]

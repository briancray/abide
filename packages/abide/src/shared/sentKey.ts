import { RPC_SERVER } from './RPC_SERVER.ts'

/**
 * The key a source's write was sent under: the one named beside what it writes, or else 46.23 — the
 * `idempotency-key` of the request carrying it, a queued call's own on every send of it.
 */
export function sentKey(
    args: { key?: unknown } | undefined,
): string | undefined {
    return (
        (args?.key as string | undefined) ??
        RPC_SERVER.request().headers.get('idempotency-key') ??
        undefined
    )
}

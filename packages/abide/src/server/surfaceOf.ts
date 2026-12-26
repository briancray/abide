import type { Method } from '#shared/rpc.ts'
import { surfaceName } from '#shared/surfaceName.ts'

import { argsDocumentOf } from './argsContract.ts'
import type { Mount, Mounted } from './mountHandlers.ts'

/** A generated listing a handler may be carried by (20.1). */
export type Surface = 'mcp' | 'openapi' | 'cli'

/** A handler as a generated surface lists it. */
export type Listed = {
    address: string
    method: Method
    /** Its route without the leading `/` — what `call` spells it (38.8). */
    path: string
    /** What MCP and OpenAPI name it by. 20.12. */
    name: string
    description: string | undefined
    /** Its args' JSON Schema, where it has one. 19.9, 20.10. */
    schema: unknown
    /** What it answers, as JSON Schema, where its type says. 19.21. */
    result: unknown
    /** Whether it answers a stream, and each chunk's JSON Schema, where its type says. 19.37. */
    streams: boolean
    chunk: unknown
    /** 23.26 — each matcher its address names, to its anchored source. */
    matchers: Record<string, string>
}

/**
 * The handler as `surface` lists it, or `undefined` where the surface does not carry it.
 *
 * 20.1, 20.2, 20.3 — ONE PROJECTION FROM A HANDLER TO EVERY SURFACE. Withheld where its own
 * `publish` says so, and from MCP and the shell where it returns a `Response` and says nothing
 * (16.37). A MOUNTED handler is the app's, read off the
 * handler itself — its runtime `description`, and the schema probed at mount (20.10); a ROW is the
 * build's, which is all the command line holds of an app it may never have booted (38.7), read off
 * what the build wrote.
 */
export function surfaceOf(
    mount: Mount | Mounted,
    surface: Surface,
): Listed | undefined {
    // 16.71 — a private handler is its file's alone.
    if (mount.private) return undefined
    const live = 'handler' in mount ? mount : undefined
    // 16.37 — what its `publish` says, and the build's default where it says nothing.
    const carried =
        live?.handler.publish[surface] ??
        (surface === 'openapi' ? true : mount[surface])
    if (!carried) return undefined
    return {
        address: mount.address,
        method: mount.method,
        path: mount.address.slice(1),
        name: surfaceName(mount.method, mount.address),
        description:
            live === undefined ? mount.description : live.handler.description,
        schema: live === undefined ? mount.args : argsDocumentOf(live.handler),
        result: mount.result,
        streams: mount.copy?.stream === true,
        chunk: mount.chunk,
        matchers: mount.matchers,
    }
}

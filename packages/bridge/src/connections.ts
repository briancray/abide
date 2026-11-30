// 44.108 — THE SERVERS A SITE KEEPS OPEN, each opened by its connection's first call and ended by the
// site, or with the bridge. One lost stays lost: what it held is gone, and a server started in its
// place would answer the next call as if it were not.

import type { ToolAnswer } from '@abide/abide/server'

import { type OpenServer, openServer, within } from './openServer.ts'

type Connection = {
    server: string
    configuration: unknown
    life: AbortController
    opening: Promise<OpenServer>
    /** Why it is called no more, once something other than its server said so. */
    lost: string | undefined
}

/** The connections of one bridge, by the id the site gave each. */
export function connections(): {
    /** What `tool` answered on the connection `id`, opened where this is its first call. */
    call: (
        id: string,
        called: {
            server: string
            configuration: unknown
            name: string
            input: unknown
        },
        signal: AbortSignal,
    ) => Promise<ToolAnswer>
    end: (id: string) => void
    endAll: () => void
} {
    const open = new Map<string, Connection>()
    const end = (id: string): void => {
        const connection = open.get(id)
        if (connection === undefined) return
        open.delete(id)
        // An http session is told before its life ends; a process is ended by its life.
        void connection.opening.then((server) => server.close()).catch(() => {})
        connection.life.abort()
    }
    return {
        async call(id, called, signal) {
            // One disposed while this call was readied is not opened again by it.
            if (signal.aborted) throw new Error('The call was ended.')
            let connection = open.get(id)
            if (connection === undefined) {
                const life = new AbortController()
                connection = {
                    server: called.server,
                    configuration: called.configuration,
                    life,
                    opening: openServer(
                        called.server,
                        called.configuration,
                        life.signal,
                    ),
                    lost: undefined,
                }
                open.set(id, connection)
                // One that never opened held nothing, so the next call opens it.
                connection.opening.catch(() => open.delete(id))
            }
            // What the visitor has changed since is not what the site was given.
            if (
                !Bun.deepEquals(connection.configuration, called.configuration)
            ) {
                connection.lost = `The ${called.server} MCP server is configured otherwise than when this connection opened.`
                connection.life.abort()
            }
            if (connection.lost !== undefined) throw new Error(connection.lost)
            // Opening is every waiting call's, so one hanging up ends its own wait alone.
            const server = await within(connection.opening, signal)
            const lost = connection.lost ?? server.lost()
            if (lost !== undefined) throw new Error(lost)
            return server.call(
                called.name,
                called.input,
                AbortSignal.any([signal, connection.life.signal]),
            )
        },
        end,
        endAll() {
            for (const id of [...open.keys()]) end(id)
        },
    }
}

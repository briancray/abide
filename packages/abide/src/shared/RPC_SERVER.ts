import type { HandlerRoute } from './HandlerRoute.ts'
import type { remoteCopy } from './remoteCopy.ts'

/** How a call is sent to an app: the address below the app, and the init. */
export type Send = (address: string, init: RequestInit) => Promise<Response>

/**
 * What an `Rpc` asks of the server it runs on, as slots the server fills.
 *
 * Filled by `#server/installServer.ts`, `raw` by `bootApp` and `following` by each app's followers:
 * the request a rung is handed (16.11), the app a `raw` call is answered by in process (16.42), how
`handler.at` reaches another app (16.134), where
 * a call reports the value it reached, so a page's render can leave it for the browser's own call
 * (41.13), and who a trigger reaches (18.3). A leaf, for
 * `CURRENT_ROUTER`'s reason: the isomorphic `Rpc` reads these and a browser bundle must not reach
 * what fills them.
 */
export const RPC_SERVER: {
    request: () => Request
    raw: ((request: Request) => Promise<Response>) | null
    reached:
        | ((
              rpc: object,
              args: unknown,
              value: unknown,
              route: HandlerRoute | undefined,
          ) => void)
        | null
    /**
     * `ABIDE_RPC_TIMEOUT`, the `timeout` of a handler that names none.
     *
     * 16.58.
     */
    timeout: () => number | undefined
    /**
     * Every app's followers while anyone follows (`#server/Followers.ts`), which a trigger reaches.
     *
     * Empty in a browser, where a trigger is the copy's own.
     */
    following: Set<{
        /**
         * A trigger on an `Rpc`, sent to every browser following what its pattern names — or, given
         * a caller, to that one browser's follows alone — `true` the request's own. 7.10, 7.18,
         * 18.37, 18.39.
         */
        broadcast(
            rpc: object,
            member: 'invalidate' | 'refresh',
            pattern: unknown,
            caller: string | true | undefined,
        ): void
        /**
         * A free trigger, sent to every followed copy carrying one of `tags`, or to every one where
         * `tags` is `null`. 13.15.
         */
        sweep(member: 'invalidate' | 'refresh', tags: string[] | null): void
        /**
         * The `global` entry an answer came from, and the key it is filed under (`GLOBAL_GETS`).
         *
         * 18.8 — so a follower subscribed before it existed, or fed from one since evicted, is
         * fed from this one.
         */
        served(rpc: object, serving: unknown, key: string): void
    }>
    /**
     * How long a handler's own body took inside its rungs.
     *
     * 21.20 — so the answer can tell the two apart.
     */
    handled: ((rpc: object, duration: number) => void) | null
    /**
     * How a call reaches the app at a URL, with no trailing slash: over the wire, carrying the seal kept
     * for it and keeping one it refreshes.
     *
     * 16.134, 38.287 — `null` in a browser, where `handler.at` is refused (16.135).
     */
    sendTo: ((app: string) => Send) | null
    /**
     * What builds `handler.at`'s copy, beside the transport it sends through: a slot, so a browser,
     * where `at` is refused, carries none of it.
     */
    remoteCopy: typeof remoteCopy | null
} = {
    request: () => {
        throw new Error(
            'abide: a handler with middleware was called outside a request, and its rungs read the request being served. RULEBOOK 16.25.',
        )
    },
    raw: null,
    reached: null,
    timeout: () => undefined,
    following: new Set(),
    handled: null,
    sendTo: null,
    remoteCopy: null,
}

/**
 * What answers a request, by the lane the app sends it down. 37.19.
 *
 * One per arm of `answerRequest`'s dispatch: a page (and every address no route answers), an app's
 * handler, a public file, the three surfaces of abide's own a gate decides about one by one, the
 * socket mux's upgrade, and the rest of `/__abide`, the handlers abide mounts among it.
 *
 * IN THE ISOMORPHIC SEAM because a `Middleware` (from `@abide/abide`) is typed against it —
 * `Middleware<Response, { lane: Lane }>` — and one import line should carry both.
 */
export type Lane =
    | 'page'
    | 'handler'
    | 'file'
    | 'openapi'
    | 'mcp'
    | 'bridge'
    | 'socket'
    | 'abide'

// 54.2-54.4, 54.21, 54.50 — THE RUNG A HANDLER NAMES FOR WHO MAY CALL IT. A server's rung: it is filed in a
// handler's `middleware` or the per-request lane, and both run on the server.

import type { Failed } from '#shared/Failed.ts'
import type { Middleware } from '#shared/Middleware.ts'
import { type Principal, principal } from '#shared/principal.ts'
import { matchesPattern } from '#shared/reactive/matchesPattern.ts'
import { refuse } from '#shared/refuse.ts'

import { currentRequestScope } from './requestScope.ts'
import { signedOut } from './signedIn.ts'

// `Extra` is what the function reads of the context beside the request, a handler's `args` say, and is
// what the rung then asks of its lane: one reading `args` is refused by the app's own, which has none.
type Admits<Extra extends object> =
    | Partial<Principal>
    | ((
          principal: Principal,
          ctx: { request: Request } & Extra,
      ) => boolean | Promise<boolean>)

type SignedOut = Failed<'SignedOut', undefined>

/**
 * A rung admitting a signed-in caller whose `principal.resolved` holds `admits`, or whom `admits`
 * passes where it is a function, and answering anyone else as an address nothing serves: 54.2, 54.3,
 * 54.21.
 */
export function authorize<Extra extends object = object>(
    admits: Admits<Extra>,
    options: {
        /** 403, the default, refuses `Forbidden`; 404 answers as an address nothing serves (54.21). */
        status: 404
    },
): Middleware<
    never,
    Extra,
    SignedOut | Failed<'NotFound', { path: string; method: string }>
>
/**
 * A rung admitting a signed-in caller whose `principal.resolved` holds `admits`, or whom `admits`
 * passes where it is a function, and refusing anyone else `Forbidden`: 54.2, 54.3, 54.4.
 */
export function authorize<Extra extends object = object>(
    admits: Admits<Extra>,
    options?: {
        /** What the `Forbidden` refusal says. */
        message?: string | undefined
        /** 403, the default, refuses `Forbidden`; 404 answers as an address nothing serves (54.21). */
        status?: 403 | undefined
    },
): Middleware<never, Extra, SignedOut | Failed<'Forbidden', undefined>>
export function authorize<Extra extends object = object>(
    admits: Admits<Extra>,
    options: {
        message?: string | undefined
        status?: 403 | 404 | undefined
    } = {},
): Middleware<
    never,
    Extra,
    | SignedOut
    | Failed<'Forbidden', undefined>
    | Failed<'NotFound', { path: string; method: string }>
> {
    const refused =
        options.status === 404
            ? hidden
            : refuse.named('Forbidden', {
                  status: 403,
                  message: options.message,
              })
    const passes =
        typeof admits === 'function'
            ? admits
            : (resolved: Principal) => matchesPattern(resolved, admits)
    return async (next, ctx) => {
        const resolved = await principal.resolved
        if (!resolved.authenticated) return signedOut()
        return (await passes(resolved, ctx)) ? next() : refused()
    }
}

// 54.21 — the refusal 15.7 answers an address nothing serves, word for word, so the two cannot be
// told apart: its path is the one routing reads, below the mount, and not the one bun received. An
// in-process call has no request, and names no path.
function hidden(): Failed<'NotFound', { path: string; method: string }> {
    const asked = currentRequestScope()?.request
    return refuse.notFound({
        path: asked === undefined ? '' : new URL(asked.url).pathname,
        method: asked?.method ?? '',
    })
}

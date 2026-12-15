// 23.39 — AN RPC FILE OF THE OTHER BUILD, AS THIS BUILD HOLDS IT: what a server module of the native
// build importing one of `src/web/` is handed, in place of the file, which this build never carries.
// The handler as the web build answers it at `APP_URL` — `handler.at`'s copy (16.134) with its app
// read at each call, since the module is built before the configuration naming it is.
//
// MOUNTED AS WELL AS CALLED: the server table mounts it at the file's address, so a page's call to its
// own origin (16.10) is answered by it, and so sent on to the web build (16.137). Listed on no surface:
// the build that runs the handler lists it.
//
// THE WEB BUILD CANNOT REACH THE NATIVE ONE, which listens on its own machine (36.25), so a stand-in of
// the native build's file refuses at each call instead (16.139).

import type { Build } from '#shared/BUILDS.ts'
import { problemOf } from '#shared/Failed.ts'
import { refuse } from '#shared/refuse.ts'
import { remoteCopy } from '#shared/remoteCopy.ts'
import { declare, type Method } from '#shared/rpc.ts'
import { RPC_SERVER } from '#shared/RPC_SERVER.ts'

import { publicUrl } from './config.ts'

const UNLISTED = { publish: { mcp: false, cli: false, openapi: false } }

/**
 * The stand-in for the rpc file `build` answers at `address`, its call sending `verbs`' first: one
 * reaching `APP_URL` for the web build, and one refusing for the native build (16.137, 16.139).
 */
export function elsewhere(
    build: Build,
    verbs: readonly Method[],
    address: string,
    stream: boolean,
): unknown {
    const method = verbs[0] as Method
    const appAt = (): string | undefined =>
        build === 'web' ? publicUrl() : undefined
    const copy = remoteCopy(
        declare as never,
        method,
        verbs,
        address,
        stream,
        () => appAt() ?? '',
        (path, init) => {
            const app = appAt()
            if (app === undefined) return refusing(build, address)
            const sendTo = RPC_SERVER.sendTo
            if (sendTo === null)
                throw new Error(
                    `abide: ${address} is the ${build} build's, reached from a server alone. RULEBOOK 16.137.`,
                )
            return sendTo(app)(path, init)
        },
        UNLISTED,
    )
    // Its own `at` (16.134) reaches another app as any handler's does.
    return copy
}

/** The refusal a call is answered with where there is no app to send it to, as the wire carries one. */
function refusing(build: Build, address: string): Promise<Response> {
    const refusal =
        build === 'native'
            ? refuse(
                  501,
                  `${address} is the native build's, and the web build cannot reach the native app, which listens on its own machine. Call it from the native build. RULEBOOK 16.139.`,
              )
            : refuse(
                  503,
                  `${address} is the web build's, reached at APP_URL, and none is set. Set APP_URL to the web build's URL. RULEBOOK 16.138.`,
              )
    return Promise.resolve(
        Response.json(problemOf(refusal), {
            status: refusal.status,
            headers: { 'content-type': 'application/problem+json' },
        }),
    )
}

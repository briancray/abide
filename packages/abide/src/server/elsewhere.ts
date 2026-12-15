// 23.39 — AN RPC FILE OF THE OTHER BUILD, AS THIS BUILD HOLDS IT: what a server module of the native
// build importing one of `src/web/` is handed, in place of the file, which this build never carries.
// The handler as the web build answers it at `APP_URL` — `handler.at`'s copy (16.134) with its app
// read at each call, since the module is built before the configuration naming it is.
//
// MOUNTED AS WELL AS CALLED: the server table mounts it at the file's address, so a page's call to its
// own origin (16.10) is answered by it, and so sent on to the web build (16.137). Listed on no surface:
// the build that runs the handler lists it.
//
// 16.141 — UNDER `abide dev` SERVING BOTH BUILDS, the web build it serves, whose origin it starts this
// worker with, and never `APP_URL`, which the rest of the app still reads as the public one.
//
// THE WEB BUILD CANNOT REACH THE NATIVE ONE, which listens on its own machine (36.25), so a stand-in of
// the Mac build's file refuses at each call instead (16.139).

import { atAppUrl, type Build } from '#shared/BUILDS.ts'
import { dev } from '#shared/dev.ts'
import { refuse } from '#shared/refuse.ts'
import { remoteCopy } from '#shared/remoteCopy.ts'
import { declare, type Method } from '#shared/rpc.ts'
import { UNLISTED } from '#shared/UNLISTED.ts'

import { answered } from './answerFailure.ts'
import { publicUrl } from './config.ts'
import { isLoopbackUrl } from './nativeLogin.ts'
import { sendTo } from './remote.ts'

/**
 * The stand-in for the rpc file `build` answers at `address`, its call sending `verbs`' first: one
 * reaching `APP_URL`, or the web build `abide dev` serves beside it, for the web build, and one
 * refusing for the Mac build (16.137, 16.139, 16.141).
 */
export function elsewhere(
    build: Build,
    verbs: readonly Method[],
    address: string,
    stream: boolean,
): unknown {
    const method = verbs[0] as Method
    const appAt = (): string | undefined =>
        atAppUrl(build)
            ? (process.env.ABIDE_DEV_WEB_URL ?? publicUrl())
            : undefined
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
            // 16.140 — a test, or `abide dev` serving no web build, reaches a web build on this
            // machine, never the one deployed.
            const session =
                process.env.NODE_ENV === 'test'
                    ? 'bun test'
                    : dev()
                      ? 'abide dev'
                      : undefined
            if (
                session !== undefined &&
                app !== process.env.ABIDE_DEV_WEB_URL &&
                !isLoopbackUrl(new URL(app))
            )
                return Promise.resolve(
                    answered(
                        refuse(
                            503,
                            `${address} is the web build's, and under ${session} it is reached on this machine alone, where APP_URL is ${app}. ${session === 'bun test' ? 'Set APP_URL to a web build the test serves on this machine' : 'Serve the web build beside the Mac one (abide dev with no build flag), or set APP_URL to a web build on this machine'}. RULEBOOK 16.140.`,
                        ),
                    ),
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
    const refusal = !atAppUrl(build)
        ? refuse(
              501,
              `${address} is the Mac build's, and the web build cannot reach the Mac app, which listens on its own machine. Call it from the Mac build. RULEBOOK 16.139.`,
          )
        : refuse(
              503,
              `${address} is the web build's, reached at APP_URL, and none is set. Set APP_URL to the web build's URL. RULEBOOK 16.138.`,
          )
    return Promise.resolve(answered(refusal))
}

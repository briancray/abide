// 23.39 — AN RPC FILE OF THE WEB BUILD, AS ANOTHER BUILD HOLDS IT: what a server module of the native
// build importing one of `src/web/` is handed, in place of the file, which this build never carries.
// The handler as the web build answers it at `ABIDE_URL` — `handler.at`'s copy (16.134) with its app
// read at each call, since the module is built before the configuration naming it is.
//
// MOUNTED AS WELL AS CALLED: the server table mounts it at the file's address, so a page's call to its
// own origin (16.10) is answered by it, and so sent on to the web build (16.137). Listed on no surface:
// the build that runs the handler lists it.
//
// 16.140 — UNDER `abide dev` SERVING BOTH BUILDS, the web build it serves, whose origin it starts this
// worker with, and never `ABIDE_URL`, which the rest of the app still reads as the public one.

import type { Failed } from '#shared/Failed.ts'
import { isDev } from '#shared/isDev.ts'
import { refuse } from '#shared/refuse.ts'
import { remoteCopy } from '#shared/remoteCopy.ts'
import { declare, type Method } from '#shared/rpc.ts'
import { UNLISTED } from '#shared/UNLISTED.ts'

import { answered } from './answerFailure.ts'
import { webBuildUrl } from './config.ts'
import { isLoopbackUrl } from './isLoopbackUrl.ts'
import { sendTo } from './remote.ts'

/**
 * The stand-in for the web build's rpc file at `address`, its call sending `verbs`' first and each of
 * `faces` its own: reaching `ABIDE_URL`, or the web build `abide dev` serves beside this one (16.137, 16.140).
 */
export function elsewhere(
    verbs: readonly Method[],
    address: string,
    stream: boolean,
    faces: Readonly<Record<string, Method>>,
): unknown {
    const method = verbs[0] as Method
    const copy = remoteCopy(
        declare as never,
        method,
        verbs,
        address,
        stream,
        () => webBuildUrl() ?? '',
        (path, init) => {
            const app = reachedWebBuild(`${address} is the web build's`)
            return typeof app === 'string'
                ? sendTo(app)(path, init)
                : Promise.resolve(answered(app))
        },
        faces,
        UNLISTED,
    )
    // Its own `at` (16.134) reaches another app as any handler's does.
    return copy
}

/**
 * The web build every other build reaches (16.137, 16.140) — and `principal.at` with no URL (26.33) — or
 * the refusal saying why there is none to reach, `subject` the clause it opens with: no `ABIDE_URL`
 * (16.138), or one off this machine under a test or a dev session serving no web build (16.139).
 */
export function reachedWebBuild(
    subject: string,
): string | Failed<'HttpError', undefined> {
    const app = webBuildUrl()
    if (app === undefined)
        return refuse(
            503,
            `${subject}, reached at ABIDE_URL, and none is set. Set ABIDE_URL to the web build's URL. RULEBOOK 16.138.`,
        )
    // 16.139 — a test, or `abide dev` serving no web build, reaches a web build on this machine,
    // never the one deployed.
    const session =
        process.env.NODE_ENV === 'test'
            ? 'bun test'
            : isDev()
              ? 'abide dev'
              : undefined
    if (
        session !== undefined &&
        app !== process.env.ABIDE_DEV_WEB_URL &&
        !isLoopbackUrl(new URL(app))
    )
        return refuse(
            503,
            `${subject}, and under ${session} it is reached on this machine alone, where ABIDE_URL is ${app}. ${session === 'bun test' ? 'Set ABIDE_URL to a web build the test serves on this machine' : 'Serve the web build beside this one (abide dev with no build flag), or set ABIDE_URL to a web build on this machine'}. RULEBOOK 16.139.`,
        )
    return app
}

// EVERY SLOT `#shared` LEAVES FOR A SERVER, filled from one place rather than as a side effect of
// whichever server module a process happened to import — a compiler or a test that reaches one of
// them for a function is not made a server by it. Called where a server is entered: `bootApp`,
// `abide run`, and `@abide/abide/server`, which an app imports to be one. Filling the same functions again
// changes nothing, so each entry calls it. Four are filled elsewhere: `SCOPING.provider` at
// `requestScope.ts`'s import (its comment says why), `RPC_SERVER.raw` per boot,
// `RPC_SERVER.following` by each app's followers, and `LISTENING.timeout` by the dev worker alone.

// FIRST, AHEAD OF EVERY `#shared` MODULE BELOW: a value abide builds at a module's top level — `health`
// — is filed per request only where the provider this import installs is already in (11.32), and
// built ahead of it, it was one value for the process, every app's `onHealth` read once.
import './requestScope.ts'

import { BUILD } from '#shared/build.ts'
import { COOKIES } from '#shared/cookies.ts'
import { CSP } from '#shared/csp.ts'
import { HEALTH } from '#shared/health.ts'
import { REQUEST_AGENT } from '#shared/isNative.ts'
import { APP_NAME, TRACE } from '#shared/log.ts'
import { MOUNT } from '#shared/mount.ts'
import { PRINCIPAL } from '#shared/principal.ts'
import { PRINCIPAL_AT } from '#shared/principalAt.ts'
import { PRINCIPAL_DEVICE } from '#shared/principalDevice.ts'
import { remoteCopy } from '#shared/remoteCopy.ts'
import { RPC_SERVER } from '#shared/RPC_SERVER.ts'
import { STORE_PACKAGE } from '#shared/storedValue.ts'
import { UNEXPECTED } from '#shared/UNEXPECTED.ts'

import {
    APP_PACKAGE,
    configuredMount,
    derivedAppName,
    positiveSetting,
} from './config.ts'
import { cspRung, nonce } from './csp.ts'
import { SERVER_PRINCIPAL_DEVICE } from './deviceLogin.ts'
import { handOnError } from './hooks.ts'
import { recordInRender } from './PageRender.ts'
import { SERVER_PRINCIPAL } from './principal.ts'
import { SERVER_PRINCIPAL_AT } from './principalAt.ts'
import { sendTo } from './remote.ts'
import { reportHealth } from './reportHealth.ts'
import { installReporting } from './reporting.ts'
import {
    answeringBuild,
    handlerTook,
    request,
    requestAgent,
    requestCookies,
} from './requestScope.ts'
import { spanned, trace } from './trace.ts'

export function installServer(): void {
    COOKIES.current = requestCookies
    MOUNT.current = configuredMount
    // 42.24 — the build of the app answering, over the one entered last.
    BUILD.current = answeringBuild
    // Every log line written inside a trace carries its id, and abide's own work its spans (24.12).
    TRACE.current = trace
    TRACE.headers = trace.headers
    TRACE.spanned = spanned
    APP_NAME.derived = derivedAppName
    // 8.29 — the name every shipped store keeps its values under.
    STORE_PACKAGE.name = () => APP_PACKAGE.current.name
    UNEXPECTED.report = handOnError
    HEALTH.report = reportHealth
    installReporting()
    CSP.rung = cspRung
    CSP.nonce = nonce
    Object.assign(PRINCIPAL, SERVER_PRINCIPAL)
    // 26.31 — the other app's document read here, with the seal kept for it.
    Object.assign(PRINCIPAL_AT, SERVER_PRINCIPAL_AT)
    // 26.48 — a device login read and decided in the request being served.
    Object.assign(PRINCIPAL_DEVICE, SERVER_PRINCIPAL_DEVICE)
    // 38.141 — the user agent `isNative` reads its window off.
    REQUEST_AGENT.current = requestAgent
    // 16.11 — the request a handler's rung is handed.
    RPC_SERVER.request = request
    // 16.58 — the environment's `timeout`, for every call a handler that names none makes.
    RPC_SERVER.timeout = () => positiveSetting('ABIDE_RPC_TIMEOUT', undefined)
    RPC_SERVER.reached = recordInRender
    RPC_SERVER.handled = handlerTook
    // 16.134 — `handler.at`'s calls, sent carrying the seal 38.287 keeps.
    RPC_SERVER.sendTo = sendTo
    RPC_SERVER.remoteCopy = remoteCopy
}

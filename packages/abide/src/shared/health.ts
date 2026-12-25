// SECTION 25 — THE ACCOUNT OF THE APP, on both sides, as an `Rpc` taking no args: the server reports
// it (`#server/reportHealth.ts`, which `installServer` fills `HEALTH` with), and a browser loads it from `/__abide/health` —
// the handler abide mounts there, seeded as any handler is (25.3).
//
// KEYED ON `undefined`, as a body declaring no parameter is (11.2), so the call is what runs it
// (16.4) and no page loads an account it never asked for. The same one key `wire` reaches an
// unkeyed handler by.
//
// PURE, for `online`'s reason: an app that never names `health` does not ship it.

import { HEALTH_ADDRESS } from './ADDRESSES.ts'
import type { Build } from './BUILDS.ts'
import type { Failed } from './Failed.ts'
import { type Rpc, rpc } from './rpc.ts'
import { seededDocument } from './seededDocument.ts'
import { UNLISTED } from './UNLISTED.ts'

/** 25.4 — the account, which an app widens with what its `onHealth` adds, by declaration merging. */
export interface Health {
    version: string
    abide: string
    startedAt: string
    /** 25.6 — the build the server answering was made for. */
    build: Build
    /** 25.7 — whether the app names a login page (`ABIDE_LOGIN_URL`) to log in to it through. */
    login: boolean
    /** 25.8 — whether the app keeps a release of its native app (38.290), so `/__abide/releases` answers a feed. */
    releases: boolean
}

/**
 * The slot `health` reports through: a browser's fetch, which the server replaces.
 *
 * A refused fetch is returned, so `health` refuses as any handler's copy does (15.5); a seed the
 * server painted settled is answered at once (41.27).
 */
export const HEALTH: {
    report: () =>
        | Health
        | Failed<string, unknown>
        | Promise<Health | Failed<string, unknown>>
} = {
    report: browserHealthReport,
}

/** A browser's `HEALTH.report`: the seeded answer to `/__abide/health`. */
export function browserHealthReport():
    | Health
    | Failed<string, unknown>
    | Promise<Health | Failed<string, unknown>> {
    return seededDocument<Health>(HEALTH_ADDRESS)
}

/** The account of the app this call is in. */
export const health: Rpc<Health, undefined> = /* @__PURE__ */ rpc(
    () => HEALTH.report(),
    UNLISTED,
) as Rpc<Health, undefined>

// SECTION 37 — THE LIFECYCLE HOOKS, called from a `.abide`'s `<script server>` or an rpc file
// rather than exported from it (37.1). Each call files its function here, at the ROUTE of the file that
// called it, and hands back what unfiles it; `createApp` reads what is filed once every module
// holding a server block has run.
//
// WHICH ROUTE IS ASKED OF THE MODULE BEING EVALUATED, not of the hook: the compiled server module
// calls `fileRoute` with its route before its server block's body and with `undefined` after it,
// and a server block cannot await at its top level (34.3), so the window is synchronous. A hook
// called outside every server block — a test, a script — files at the root.
//
// PROCESS-WIDE, like the modules that call them: each is evaluated once per process, so a second
// `App` in it boots under the same hooks (42.12's sharing, from the other side) — save those a
// platform directory's file filed, which the build answering (`build()`) reads only where it is
// that directory's own (37.32, 42.24).

import { build } from '#shared/build.ts'
import type { Build, Platform } from '#shared/BUILDS.ts'
import { type Failed, isFailed } from '#shared/Failed.ts'
import { isAbort } from '#shared/isAbort.ts'
import { namedLogger } from '#shared/log.ts'
import type { Rung } from '#shared/Middleware.ts'
import type { Principal } from '#shared/principal.ts'
import { isThenable } from '#shared/reactive/isThenable.ts'
import { refuse } from '#shared/refuse.ts'
import type { Report } from '#shared/report.ts'
import {
    coversRoute,
    parseRoutePattern,
    type Segment,
} from '#shared/routePattern.ts'
import type { Schema } from '#shared/Schema.ts'

import { invalidateConfig } from './config.ts'
import type { LauncherOptions } from './launcherOptions.ts'
import { currentRequestScope } from './requestScope.ts'

/**
 * What answers a request, by the lane the app sends it down. 37.19.
 *
 * One per arm of `answerRequest`'s dispatch: a page (and every address no route answers), an app's
 * handler, a public file, the three surfaces of abide's own a gate decides about one by one, the
 * socket mux's upgrade, and the rest of `/__abide`, the handlers abide mounts among it.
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

/** What an app rung is handed: the request, and what answers it (37.19). */
export type AppContext = { request: Request; lane: Lane }

/** A rung `middleware` files: what `next` answered passed on, or a refusal in its place (37.14). */
export type AppRung = (
    next: (ctx?: { request: Request }) => Promise<Response>,
    ctx: AppContext,
) =>
    | Response
    | Failed<string, unknown>
    | Promise<Response | Failed<string, unknown>>

/** An app rung as its lane composes it, a refusal it returned already answered (37.14). */
export type LaneRung = Rung<AppContext, Response>

/** How a lane answers a refusal one of its rungs returned, in that lane's representation (37.14). */
export type RefusalAnswer = (
    failure: Failed<string, unknown>,
    request: Request,
) => Response | Promise<Response>

export type Env = Record<string, string | undefined>
export type ConfigDefaults = (env: Env) => unknown
export type ConfigOptions = { schema?: Schema<unknown> | undefined }

type Wrapper = (inner: () => Promise<void>) => void | Promise<void>

/** One hook, at the route of the file that filed it. 37.1. */
type Filed<T> = {
    route: string
    segments: Segment[]
    /**
     * 37.7 — the platform directory (`src/macos/`, `src/web/`, …) of the file that filed it, which
     * stands inside one at its route outside every one; 37.32 — and is read in that build alone.
     */
    platform: Platform | undefined
    item: T
}

/** Everything the lifecycle hooks filed, for `createApp` to read once the app's modules have run. */
export const HOOKS = {
    rungs: [] as Filed<AppRung>[],
    starts: [] as Filed<Wrapper>[],
    stops: [] as Filed<Wrapper>[],
    errors: [] as Filed<(error: unknown) => unknown>[],
    health: [] as Filed<() => unknown>[],
    config: [] as Filed<{
        defaults: ConfigDefaults | null
        options: ConfigOptions | undefined
    }>[],
    principal: [] as Filed<(claims: unknown) => unknown | Promise<unknown>>[],
    launcher: [] as Filed<() => LauncherOptions>[],
    pairing: [] as Filed<() => readonly string[]>[],
    reports: [] as Filed<(report: Report) => unknown>[],
    snapshot: [] as Filed<Allows>[],
    release: [] as Filed<Allows>[],
    install: [] as Filed<Allows>[],
}

/** Whether a caller may have what a hook guards: `onSnapshot`'s, `onRelease`'s and `onInstall`'s answer. */
export type Allows = (caller: Principal) => boolean | Promise<boolean>

const ROOT = '/'

// The route a hook called now is filed at — the server block or rpc file being evaluated, or
// the root — and the platform directory that file is under.
let filing: string | undefined
let filingPlatform: Platform | undefined

/**
 * Sets the route the hooks called next are filed at, or the root again for `undefined`.
 *
 * 37.1 — what a compiled server module calls around its `<script server>`, and the plugin around an
 * rpc file; nothing an app writes.
 */
export function fileRoute(
    route: string | undefined,
    platform?: Platform,
): void {
    filing = route
    filingPlatform = platform
}

/** 37.32 — whether `entry` is read in the build entered: filed outside every platform directory, or in its own. */
function entered(entry: Filed<unknown>, entering: string): boolean {
    return entry.platform === undefined || entry.platform === entering
}

const LIFECYCLE_LOG = namedLogger('abide:lifecycle')

function filed<T>(list: Filed<T>[], item: T): () => void {
    const route = filing ?? ROOT
    const entry: Filed<T> = {
        route,
        segments: parseRoutePattern(route),
        platform: filingPlatform,
        item,
    }
    list.push(entry)
    // 37.7 — by route depth, then by route, then outside a build directory before inside one, then
    // in the order called: kept sorted as it is filed, so a reader walks it in order and sorts
    // nothing per request. The sort is stable and the
    // entry lands last, so a tie stays in the order called.
    list.sort(byRoute)
    return () => {
        const at = list.indexOf(entry)
        if (at !== -1) list.splice(at, 1)
    }
}

function byRoute(one: Filed<unknown>, two: Filed<unknown>): number {
    if (one.segments.length !== two.segments.length)
        return one.segments.length - two.segments.length
    if (one.route !== two.route) return one.route < two.route ? -1 : 1
    if ((one.platform === undefined) !== (two.platform === undefined))
        return one.platform === undefined ? -1 : 1
    return 0
}

/** What `list` filed that `entering` reads (37.32) — the build answering, where none is named — in 37.7's order. */
export function inOrder<T>(
    list: readonly Filed<T>[],
    entering: Build = build(),
): T[] {
    const items: T[] = []
    for (const entry of list)
        if (entered(entry, entering)) items.push(entry.item)
    return items
}

/**
 * `rung` with a refusal it returns answered by `answer`.
 *
 * 37.14, 37.15 — PER LINK, not at the onion's edge: a rung outside this one is handed the answer
 * from `next`, so one that reads a `Response` (29.2's) reads one whichever rung inside it refused.
 */
function answering(
    rung: AppRung,
    answer: RefusalAnswer,
    laneOf: ((request: Request) => Lane) | undefined,
): LaneRung {
    return async (next, ctx) => {
        // 37.19 — A REQUEST A RUNG HANDS `next` IS ANSWERED BY WHAT ITS OWN ADDRESS ROUTES TO, asked
        // again before routing (`laneOf`) and kept after it, where routing has already chosen.
        const result = await rung(
            (given) =>
                next(
                    given === undefined || given.request === ctx.request
                        ? ctx
                        : {
                              request: given.request,
                              lane:
                                  laneOf === undefined
                                      ? ctx.lane
                                      : laneOf(given.request),
                          },
                ),
            ctx,
        )
        return isFailed(result) ? answer(result, ctx.request) : result
    }
}

/**
 * The rungs filed at the root route, which run before routing. 37.3.
 *
 * `laneOf` is what the dispatch would answer a request with (37.19), asked of one a rung hands on.
 */
export function rootRungs(
    answer: RefusalAnswer,
    laneOf: (request: Request) => Lane,
): LaneRung[] {
    const entering = build()
    const rungs: LaneRung[] = []
    for (const entry of HOOKS.rungs)
        if (entry.route === ROOT && entered(entry, entering))
            rungs.push(answering(entry.item, answer, laneOf))
    return rungs
}

/**
 * The rungs filed below the root over `route`, outermost first.
 *
 * 37.2 — every rung filed at `route` or at a route that is its front, the root's aside: those ran
 * before routing (37.3).
 */
export function rungsOver(route: string, answer: RefusalAnswer): LaneRung[] {
    const segments = parseRoutePattern(route)
    const entering = build()
    const rungs: LaneRung[] = []
    for (const entry of HOOKS.rungs)
        if (
            entry.route !== ROOT &&
            entered(entry, entering) &&
            coversRoute(entry.segments, segments)
        )
            rungs.push(answering(entry.item, answer, undefined))
    return rungs
}

/**
 * Files middleware rungs over the calling file's route; returns what unfiles them.
 *
 * 37.3 at the root — pre-routing, over the request and the response, in the order registered. 37.2
 * below it — after routing, over what that route and those below it answer.
 */
export function middleware(...rungs: AppRung[]): () => void {
    const unfile: (() => void)[] = []
    for (const rung of rungs) unfile.push(filed(HOOKS.rungs, rung))
    return () => {
        for (const undo of unfile) undo()
    }
}

/**
 * Files a hook wrapping the app's boot; returns what unfiles it.
 *
 * 37.4 — wraps `createApp`. `start` is the boot; a hook that never calls it boots nothing.
 */
export function onStart(
    fn: (start: () => Promise<void>) => void | Promise<void>,
): () => void {
    return filed(HOOKS.starts, fn)
}

/**
 * Files a hook wrapping the app's teardown; returns what unfiles it.
 *
 * 37.4 — wraps `App.stop`'s teardown.
 */
export function onStop(
    fn: (stop: () => Promise<void>) => void | Promise<void>,
): () => void {
    return filed(HOOKS.stops, fn)
}

/**
 * Files a hook handed every unexpected error its route answers; returns what unfiles it.
 *
 * 37.5.
 */
export function onError(fn: (error: unknown) => unknown): () => void {
    return filed(HOOKS.errors, fn)
}

/**
 * Files a health reporter whose account is merged over the baseline, or whose refusal is the answer;
 * returns what unfiles it.
 *
 * 25.2, 25.5, 37.7.
 */
export function onHealth(report: () => unknown | Promise<unknown>): () => void {
    return filed(HOOKS.health, report)
}

/**
 * Files who may take a snapshot of the app's data folder (`/__abide/snapshot`); returns what
 * unfiles it.
 *
 * 38.297 — the snapshot is answered where any one filed answers `true` for the caller.
 */
export function onSnapshot(answer: Allows): () => void {
    return filed(HOOKS.snapshot, answer)
}

/**
 * Files who may send the native app's releases to `/__abide/releases`; returns what unfiles it.
 *
 * 38.321 — a release is kept only where any one filed answers `true` for the caller.
 */
export function onRelease(answer: Allows): () => void {
    return filed(HOOKS.release, answer)
}

/**
 * Files who may install and update the native app — `/__abide/install` and the releases below
 * `/__abide/releases`; returns what unfiles it.
 *
 * 38.331 — answered to every caller where none is filed, and to one any filed answers `true` for
 * where one is.
 */
export function onInstall(answer: Allows): () => void {
    return filed(HOOKS.install, answer)
}

/**
 * Files config defaults and a schema, composed with every other; returns what unfiles them.
 *
 * 27.6, 37.7 — merged in route order rather than replacing. 27.10 — the read after either is
 * resolved under what is filed now, not what was filed when `config` was last read.
 */
export function onConfig(
    fn: ConfigDefaults | null,
    options?: ConfigOptions,
): () => void {
    const unfile = filed(HOOKS.config, { defaults: fn, options })
    invalidateConfig()
    return () => {
        unfile()
        invalidateConfig()
    }
}

/**
 * Files a function resolving a principal from its claims, composed with every other; returns what
 * unfiles it.
 *
 * 37.7 — each is handed the claims, and what they answer is merged in route order.
 */
export function onPrincipal(
    resolve: (claims: unknown) => unknown | Promise<unknown>,
): () => void {
    return filed(HOOKS.principal, resolve)
}

/**
 * Files what the native app's window and launcher are; returns what unfiles it.
 *
 * 38.80 — called in `src/macos/launcher.abide` alone (38.107), and read as the app launches.
 */
export function onLauncher(options: () => LauncherOptions): () => void {
    return filed(HOOKS.launcher, options)
}

/**
 * Files the Claude Code arguments every pairing's command and install carry after `--`, asked in the
 * asking request's scope; returns what unfiles it.
 *
 * 44.76 — the site's, per person: a request names none (44.74).
 */
export function onPairing(args: () => readonly string[]): () => void {
    return filed(HOOKS.pairing, args)
}

/**
 * Files where the app's problem reports go, handed each `Report` a person sends; returns what unfiles
 * it.
 *
 * 37.7, 48.6 — every one filed is handed each report, in route order.
 */
export function onReport(
    send: (report: Report) => void | Promise<void>,
): () => void {
    return filed(HOOKS.reports, send)
}

/**
 * Logs an unexpected error and hands it to every `onError` hook.
 *
 * 37.5 — AN UNEXPECTED ERROR IS ALWAYS WRITTEN, and every `onError` is then handed it. A hook that
 * throws is itself written rather than let loose on the request that was already failing.
 */
export function reportUnexpected(error: unknown): void {
    LIFECYCLE_LOG.error(error)
    handOnError(error)
}

function hookThrew(thrown: unknown): void {
    LIFECYCLE_LOG.error('an onError hook threw', thrown)
}

/**
 * Hands an error to every `onError` hook, writing nothing of its own.
 *
 * 12.6 — the half of 37.5 a failure already warned on its own namespace is owed. An abort is
 * written and handed to none (37.28).
 */
export function handOnError(error: unknown): void {
    if (isAbort(error)) return
    // 37.5 — NEAREST ROUTE FIRST, over the route the request matched; outside every request, or
    // before one matched, the root's alone.
    const route = currentRequestScope()?.route
    const segments = route === undefined ? undefined : parseRoutePattern(route)
    const entering = build()
    for (let at = HOOKS.errors.length - 1; at >= 0; at -= 1) {
        const entry = HOOKS.errors[at] as Filed<(error: unknown) => unknown>
        const reaches =
            entered(entry, entering) &&
            (entry.route === ROOT ||
                (segments !== undefined &&
                    coversRoute(entry.segments, segments)))
        if (!reaches) continue
        try {
            const answered = entry.item(error)
            // 37.31 — unhandled, it would be a failure of its own, handed to this hook again.
            if (isThenable(answered)) answered.then(undefined, hookThrew)
        } catch (thrown) {
            hookThrew(thrown)
        }
    }
}

/**
 * The `Failed` a thrown error answers with: a refusal as it is, anything else a reported 500.
 *
 * 16.40 — a refusal at its own status. 16.41 — anything else is the server's fault, and says
 * nothing about itself to the caller: the log and `onError` get it (37.5).
 *
 * 16.63 — A CLIENT THAT LEFT IS NOT A FAULT: once the request's signal has aborted, what was thrown
 * is the cancellation arriving, so it answers `aborted` and is not reported — a handler's throw and a
 * page render's alike, because both answer here.
 */
export function failureOf(error: unknown): Failed<string, unknown> {
    if (isFailed(error)) return error
    if (currentRequestScope()?.request?.signal.aborted === true)
        return refuse.aborted()
    reportUnexpected(error)
    return refuse(500)
}

// SECTION 42 — THE APP OBJECT. What a host, a test or a script holds the app as, and what both
// commands that serve are built on: a served build over what the build wrote and `abide dev` over
// what its worker compiled. Where the parts come from is the caller's (`sources`); what is done with
// them — the hooks, the onion, the one scope a request is answered in — is here, once.

import { existsSync } from 'node:fs' // bun exposes no sync existence check of its own
import { resolve } from 'node:path' // bun exposes no path helpers of its own

import { build } from '#shared/build.ts'
import type { Build } from '#shared/BUILDS.ts'
import { FAILURE_STATUS_TEXT } from '#shared/FAILURE_STATUS_TEXT.ts'
import { framingOf } from '#shared/framing.ts'
import { IN_PROCESS_ORIGIN } from '#shared/IN_PROCESS_ORIGIN.ts'
import type { Lane } from '#shared/Lane.ts'
import { namedLogger } from '#shared/log.ts'
import { LONGEST_DELAY } from '#shared/LONGEST_DELAY.ts'
import { compose } from '#shared/Middleware.ts'
import { unmountedFrom } from '#shared/mount.ts'
import { PRINCIPAL_HEADER } from '#shared/PRINCIPAL_HEADER.ts'
import {
    abortStopSignal,
    appBoots,
    renewStopSignal,
} from '#shared/reactive/abortSignal.ts'
import { deferHomes, enteredHomes } from '#shared/reactive/scoped.ts'
import { refuse } from '#shared/refuse.ts'
import { RPC_SERVER } from '#shared/RPC_SERVER.ts'

import { answered as answeredRefusal, laneFailure } from './answerFailure.ts'
import {
    answerRequest,
    type AppSources,
    laneOf,
    opensWith,
} from './answerRequest.ts'
import { Mux, type MuxConnection } from './answerSocket.ts'
import {
    type Builder,
    processBuild,
    servedBuild,
    spawnedBuild,
} from './appBuild.ts'
import { holdsApp } from './appTree.ts'
import { bearerOf } from './bearerOf.ts'
import { buildEnvironment, standBuild } from './buildEnvironment.ts'
import { defaultBuild, isSplit } from './buildsOf.ts'
import { presumeCaller } from './callerOf.ts'
import {
    APP_PACKAGE,
    type AppPackage,
    config,
    configuredMount,
    invalidateConfig,
    ownOrigin,
    packageUnder,
    positiveSetting,
    publicUrl,
} from './config.ts'
import { fileIfLoading } from './filedLoads.ts'
import { Followers } from './Followers.ts'
import { McpSurface } from './generatedSurfaces.ts'
import {
    type AppContext,
    HOOKS,
    inOrder,
    reportUnexpected,
    rootRungs,
} from './hooks.ts'
import { installServer } from './installServer.ts'
import { startJobs, stopJobs } from './job.ts'
import { followedIn, type Mount } from './mountHandlers.ts'
import {
    admitsMux,
    listenerOptions,
    muxSocketOptions,
    upgraded,
} from './muxUpgrade.ts'
import { noteBooted, noteWindow, noteWindowSeal } from './nativeWindow.ts'
import { exporting, startExporting, stopExporting } from './otlpExport.ts'
import { packageDirectory } from './packageDirectory.ts'
import { takeParked } from './parkedAnswers.ts'
import { plainAnswer } from './plainAnswer.ts'
import { presumePrincipal, sealAllows } from './principal.ts'
import { realOrAsGiven } from './realOrAsGiven.ts'
import {
    type AnsweringApp,
    applyWritten,
    currentRequestScope,
    holdScope,
    inReleasedScope,
    LISTENING,
    RECEIVED_BY,
    RECEIVED_FROM,
    rungsTook,
    serverTiming,
} from './requestScope.ts'
import { heldBody } from './streamEvent.ts'
import { traceResponse, writeRequestSpan } from './trace.ts'
import { watchFiles } from './watchFiles.ts'

// 28.8 — one line per request.
const REQUEST_NAMESPACE = 'abide:request'
const REQUEST_LOG = namedLogger(REQUEST_NAMESPACE)

// 42.18 — HALF OF `docker stop`'s TEN-SECOND GRACE, the shortest a common supervisor gives before its
// `SIGKILL`: the other half is `onStop`'s, so the teardown runs before the kill rather than being cut
// by it.
const STOP_TIMEOUT = 5000

/** Who a scope `App.run` or `App.fetch` opens is answered as, over what its request's cookies say. */
export type Presumed = {
    /** Who the scope is answered as, in place of what its request's cookies say. */
    principal?: Record<string, unknown> | undefined
    /** The `principal.caller` the scope is answered as, in place of its request's. */
    caller?: string | undefined
}

/** The app object: what a host, a test or a script holds the app as. */
export interface App {
    fetch(request: Request, options?: Presumed): Promise<Response>
    run<Result>(
        fn: () => Result | Promise<Result>,
        options?: { request?: Request | undefined } & Presumed,
    ): Promise<Result>
    listen(options?: {
        /** The TCP port listened on, Bun's default where none is given. */
        port?: number | undefined
        /** The host listened on, Bun's default where none is given. */
        hostname?: string | undefined
        /** A unix socket's path, listened on in place of a port and a host. */
        unix?: string | undefined
        /** The files holding the certificate and key https is served with — plain http where none is given. 42.26. */
        tls?: { cert: string; key: string } | undefined
    }): Promise<void>
    stop(): Promise<void>
    [Symbol.asyncDispose](): Promise<void>
}

/**
 * The app this process was started in, booted off what `abide build` left beside it.
 *
 * 42.1 — found where the CLI finds it (38.25), and booted off the build (38.27) — under `bun test`,
 * the build of its sources as they stand (42.16), which the test preload served already (38.109).
 */
export async function createApp(options?: {
    /** The build to boot: `macos` or `web`. The Mac one where `src/macos/` holds a file, else web, where none is named. */
    build?: Build | undefined
}): Promise<App> {
    const root = appRoot(undefined)
    // 42.23 — the build named, or the one `defaultBuild` names.
    const build = options?.build ?? defaultBuild(root)
    const app = await appOnDisk(
        root === undefined
            ? undefined
            : { root, out: await processBuild(root, undefined, build) },
        spawnedBuild,
        build,
    ).boot()
    if (typeof app === 'string')
        throw new Error(`abide: createApp found ${app}`)
    return app
}

/**
 * One app, as one invocation means it: FOUND ONCE, and everything a command derives — the banner's
 * identity, the shell's handler table, the boot — read off this rather than found again from where
 * the process happens to stand. An app on disk (`appOnDisk`), or the one an executable holds.
 */
export type AppHandle = {
    /** 27.3's name and version: the banner's, and what a script `run` resolves its configuration with. */
    package: AppPackage
    /**
     * The handler table of a build already there, NEVER ONE MADE FOR THE ASKING: `call` and the
     * shell are aimed at a running app (38.7), which this tree may not even be. Empty where none.
     */
    handlers: () => Promise<Mount[]>
    /** The app's build made this process's, and booted — or why there is nothing to boot. */
    boot: () => Promise<App | string>
    /** 38.274 — the build `boot` boots, and the one a script `run` enters. */
    build: Build
    /** 38.278 — whether the app's builds answer differently (`isSplit`). */
    split: boolean
    /**
     * 38.279 — `ABIDE_URL` as the app configures it: its `onConfig` defaults, read once the build is
     * entered, under the environment. `undefined` where none is set.
     */
    publicUrl: () => Promise<string | undefined>
}

/** Why there is no app where none was named: where 38.25 looked. 38.26. */
export function noAppHere(): string {
    return `no app here. Looked for a .abide under ${resolve('src')}, or under ${process.cwd()} where it has no src.`
}

/**
 * The app on disk at `found` — its source root and build directory, both absolute — or the
 * refusal where nothing was found. Its boot builds it with `build` where nobody has (38.100).
 */
export function appOnDisk(
    found: { root: string; out: string } | undefined,
    build: Builder,
    wanted: Build,
): AppHandle {
    if (found === undefined)
        return {
            package: packageUnder(process.cwd()),
            handlers: async () => [],
            boot: async () => noAppHere(),
            build: wanted,
            split: false,
            publicUrl: async () => {
                await buildEnvironment(wanted)
                return publicUrl()
            },
        }
    const { root, out } = found
    return {
        package: packageUnder(root),
        handlers: async () =>
            (await servedBuild(root, out, undefined, wanted))?.table.handlers ??
            [],
        boot: async () => {
            const served = await servedBuild(root, out, build, wanted)
            if (served === undefined) return `nothing under ${root} to build.`
            return bootApp(served.origin, served.load)
        },
        build: wanted,
        // Walked when read: most commands never ask.
        get split() {
            return isSplit(root)
        },
        publicUrl: async () => {
            await enteredBuild(root, out, build, wanted)
            return publicUrl()
        },
    }
}

/**
 * Enters `wanted`'s build of the app at `root` — built with `build` where nobody has — so what its
 * configuration answers (`config`, `publicUrl`, `shownName`) is the build's own; where there is no
 * build to enter, its `.env.<build>` alone (27.17). 38.87, 38.279, 38.318.
 */
export async function enteredBuild(
    root: string,
    out: string,
    build: Builder | undefined,
    wanted: Build,
): Promise<void> {
    const served = await servedBuild(root, out, build, wanted)
    if (served === undefined) await buildEnvironment(wanted)
    else await enterApp(served.origin)
}

/**
 * The app's root — `--root`, else `src` where the working directory holds one, else the working
 * directory — or `undefined` where it is no app's.
 *
 * 38.25 and 38.26 — `undefined` is a refusal and not a guess. An app's root is in a package
 * (`packageDirectory`) and holds a `.abide` file; the package is asked first, so a command run from
 * `/` answers at once rather than walking the disk.
 *
 * ITS REAL PATH, as the bundler and the resolver name every file under it: an app under `/tmp` is
 * `/private/tmp` to both, and one spelling here is one fewer at every reader downstream.
 */
export function appRoot(given: string | undefined): string | undefined {
    if (given !== undefined) return realOrAsGiven(resolve(given))
    const under = resolve('src')
    const root = realOrAsGiven(existsSync(under) ? under : process.cwd())
    return existsSync(`${packageDirectory(root)}/package.json`) &&
        holdsApp(root)
        ? root
        : undefined
}

/**
 * What an app is booted as besides its sources: its hooks module and its `package.json`.
 *
 * The two things `bootApp` reads before the boot and not through it — off the server's table of
 * the compilation this process serves (`serveApp`), or handed over by a compiled app's entry, which
 * holds the table itself.
 */
export type AppOrigin = {
    /**
     * Imports every module holding a `<script server>`, where the app has one. 37.1.
     *
     * Imported for what each CALLS: every hook it runs is filed by the time the import settles.
     */
    hooks: (() => Promise<unknown>) | undefined
    /** 27.3's name and version. */
    package: AppPackage
    /** 38.274 — the build entered, which `build()` reads. */
    build: Build
}

/**
 * An `App` as a command boots it: with the mux over its tables, which `listen` opens and `abide dev`'s
 * worker opens in its stead — one `AnsweringApp`, and one MCP surface, per app either way.
 */
export type BootedApp = App & { openMux(): Mux }

/**
 * Enters the app as this process's server — every slot `#shared` leaves for one filled, the app's
 * identity set, every server block imported — and re-resolves the configuration: the one preamble
 * `bootApp`, a script `run` and the native launcher each start with.
 *
 * 37.1 — EVERY SERVER BLOCK, imported for what it CALLS: every hook it runs is filed by the time the
 * import settles, which is before `onStart` is composed around a boot. 38.57 — RE-RESOLVED: a module
 * this process loaded first may already have read the configuration, under no identity.
 */
export async function enterApp(origin: AppOrigin): Promise<void> {
    installServer()
    APP_PACKAGE.current = origin.package
    process.env.ABIDE_BUILD = origin.build
    await buildEnvironment(origin.build)
    // 11.82 — A MODULE'S VALUE IS BUILT ONCE EVERY HOOK IS FILED. A server block's imports evaluate
    // ahead of its own `onConfig`, so a home built there ran its handler against no defaults.
    deferHomes()
    try {
        if (origin.hooks !== undefined) await origin.hooks()
    } catch (thrown) {
        enteredHomes(undefined)
        throw thrown
    }
    invalidateConfig()
    enteredHomes(fileIfLoading)
}

/** An `App` booted over the sources `load` supplies, inside the app's `onStart` hooks. */
export async function bootApp(
    origin: AppOrigin,
    load: () => Promise<AppSources>,
): Promise<BootedApp> {
    // 42.28 — counted up ahead of the entry, which is what sets the build a stop puts back.
    const standDown = standBuild(origin.build)
    const left = (): void => {
        standDown()
        invalidateConfig()
    }
    try {
        await enterApp(origin)
        return await bootEntered(load, left)
    } catch (thrown) {
        left()
        throw thrown
    }
}

/**
 * `bootApp` in a process `enterApp` already entered the app in: the native launcher's, which enters
 * once for the hooks its own page reads and boots again on every start, so its stop leaves the
 * build entered. `left` is run once the app has stopped.
 */
export async function bootEntered(
    load: () => Promise<AppSources>,
    left?: () => void,
): Promise<BootedApp> {
    // 37.4 — THE BOOT, INSIDE `onStart`. 37.6 — a throw out of a hook or out of the boot rejects
    // `createApp`, and nothing is served.
    //
    // 42.2 — THE CONFIGURATION IS READ AS PART OF THE BOOT, so a configuration that does not resolve
    // is a boot that fails rather than a first request that does.
    let sources: AppSources | undefined
    // 42.24 — THE BUILD THIS APP BOOTS, the one entered last, kept: a second build booted in the
    // process enters its own, and every scope this app opens answers as this one (`build()`).
    const booting = build()
    await compose(inOrder(HOOKS.starts), async () => {
        invalidateConfig()
        await config
        sources = await load()
    })(undefined)
    // 36.18 — once the configuration names the app, which every export is sent under.
    startExporting()
    if (sources === undefined)
        throw new Error(
            'abide: an onStart hook returned without calling start(), so the app never booted. RULEBOOK 37.4.',
        )
    const booted = sources
    // 47.10 — booted, so what the last app's stop closed may be opened again; a boot that throws opens nothing.
    appBoots()

    // 16.14, 37.3 — THE APP LANE'S ONION, composed once over the whole request path: the root
    // route's rungs, the ones below it running after routing (37.2, `answerRequest`). 21.20 — the
    // center takes its own time back out of what `fetch` counts for the whole onion.
    // 37.14 — before routing, the lane is the request's to say (15.22).
    const rungs = rootRungs(
        (failure, request) =>
            laneFailure(
                booted,
                new URL(request.url).pathname,
                failure,
                request,
            ),
        (request) => laneOf(booted, request),
    )
    const answer = compose(rungs, async ({ request }) => {
        const began = performance.now()
        const answered = await answerRequest(booted, request)
        if (rungs.length > 0) rungsTook(began - performance.now())
        return answered
    })

    // The mux over this app's tables (`openMux`): `listen` opens it, or `abide dev`'s worker, whose
    // sockets the listener holds in another process.
    let mux: Mux | undefined
    let inFlight = 0
    let drained: (() => void) | undefined
    let stopping = false
    // 42.9 — every listener `listen` bound, and what each stops watching as the app stops (42.26).
    const bound = new Set<Bun.Server<unknown>>()
    const unwatches: (() => void)[] = []
    let opened: Mux | undefined

    // 42.19, 42.20, 42.21 — inside the scope, ahead of anything that reads either.
    const presume = (options: Presumed | undefined): void => {
        if (options?.principal !== undefined)
            void presumePrincipal(options.principal, 'App.run principal')
        if (options?.caller !== undefined) presumeCaller(options.caller)
    }

    const run: App['run'] = async (fn, options) => {
        // 42.19, 42.21 — a principal or a caller is a request's, so one given alone is given a request
        // to be.
        const request =
            options?.request ??
            (options?.principal === undefined && options?.caller === undefined
                ? undefined
                : new Request(IN_PROCESS_ORIGIN))
        return inReleasedScope(
            request,
            async () => {
                presume(options)
                return await fn()
            },
            answering,
        )
    }

    const fetch: App['fetch'] = async (given, options) => {
        if (stopping) return plainAnswer('the app is stopping', 503)
        const request = belowMount(given, configuredMount(booting))
        if (request instanceof Response) return request
        // 16.94 — an answer already made, whose rungs and handler ran as the mux asked for it.
        const parked = takeParked(request)
        if (parked !== undefined) return parked
        noteWindow(request, answering)
        inFlight += 1
        // 24.10 — the request's span is stamped with its start, read only where one is written.
        const written = REQUEST_LOG.enabled()
        const startedAt = written || exporting() ? new Date().toISOString() : ''
        const started = performance.now()
        try {
            // 42.6 — `run`, with dispatch over it — and the headers every answer carries stamped
            // inside it, where the trace the request was answered under is still the current one.
            // 16.23 — the scope keeps `given` too, the one request bun will set a timeout on.
            return await inReleasedScope(
                request,
                async () => {
                    presume(options)
                    let answered: Response
                    try {
                        // 26.70 — AT THE DOOR, before any code of the app's, and never painted: an
                        // error page's layouts would load as whoever the seal names.
                        const allow = sealAllows(request)
                        answered =
                            allow === undefined ||
                            opensWith(booted, request, allow)
                                ? await answer(new RootContext(booted, request))
                                : answeredRefusal(
                                      refuse(
                                          403,
                                          'This login does not open that address.',
                                      ),
                                  )
                        if (rungs.length > 0)
                            rungsTook(performance.now() - started)
                    } catch (thrown) {
                        reportUnexpected(thrown)
                        answered = plainAnswer('internal server error', 500)
                    }
                    const stamped = beating(stamp(answered, booted.offline))
                    // 28.7 — a closed namespace does not pay for the line it would have written.
                    if (startedAt !== '')
                        writeRequestSpan(
                            request,
                            stamped.status,
                            startedAt,
                            performance.now() - started,
                            REQUEST_NAMESPACE,
                            written,
                        )
                    return stamped
                },
                answering,
                given,
            )
        } finally {
            inFlight -= 1
            if (inFlight === 0) drained?.()
        }
    }

    // 20.9, 42.12 — THE APP'S MCP SURFACE CALLS THROUGH ITS OWN `fetch`, whichever scope asks.
    const answering: AnsweringApp = {
        answer: fetch,
        mcp: new McpSurface(booted.handlers, fetch),
        held: new Set(),
        followers: new Followers(),
        build: booting,
    }
    noteBooted(answering)

    // 16.42, 42.12 — A `raw` CALL MADE ON THIS SERVER IS ANSWERED IN PROCESS, by the app answering the
    // request it was made in; only a call made outside every request falls to the app built last.
    const answerRaw = (request: Request): Promise<Response> =>
        (currentRequestScope()?.app?.answer ?? fetch)(request)
    RPC_SERVER.raw = answerRaw

    // 54.11 — OPENED TO THE NETWORK, the app's jobs start: `App.listen` and `abide dev` both open the
    // mux, after `onStart` has run, and an `App` a test only `fetch`es never runs one.
    const openMux = (): Mux => {
        startJobs()
        mux = new Mux(
            followedIn(booted.handlers),
            answering.followers,
            answering,
        )
        return mux
    }

    // 42.15 — ONE STOP, however many ask for it: a signal landing while the shell's `exit` is already
    // stopping the app is answered with that stop, and `onStop` runs once.
    let stopped: Promise<void> | undefined
    function stop(): Promise<void> {
        stopped ??= stopOnce()
        return stopped
    }

    // 42.11 — every streamed body still being written and every seed entry still standing, ended.
    // A copy, because each end unfiles itself.
    const endHeld = (): void => {
        for (const end of [...answering.held]) end()
    }

    // 42.10 — stop accepting, drain, and only then the teardown `onStop` wraps (37.4).
    async function stopOnce(): Promise<void> {
        stopping = true
        for (const unwatch of unwatches.splice(0)) unwatch()
        // 42.11 — every open socket is closed rather than left to the process's exit, and every
        // stream ended, which a listener's stop otherwise waits on for as long as it streams.
        mux?.closeAll(1001, 'the app is stopping')
        endHeld()
        // 7.20 — the app's stop signal aborted first, so the run a job has is told to end before
        // 54.40 waits it out; 54.11 — and no job starts another while the app stops.
        abortStopSignal()
        const settleJobs = stopJobs()
        const drain = (async () => {
            await Promise.all([...bound].map((server) => server.stop()))
            if (inFlight > 0)
                await new Promise<void>((done) => {
                    drained = done
                })
            await settleJobs()
            return true
        })()
        // 42.17, 42.18 — THE DRAIN HAS A DEADLINE: past it, every connection still answering is
        // closed and `onStop` runs without waiting on the rest. A request `App.fetch` was handed with
        // no socket bound has no connection to close, and is only no longer waited on.
        let deadline: ReturnType<typeof setTimeout> | undefined
        const finished = await Promise.race([
            drain,
            new Promise<false>((done) => {
                deadline = setTimeout(
                    () => done(false),
                    Math.min(
                        positiveSetting('ABIDE_STOP_TIMEOUT', STOP_TIMEOUT),
                        LONGEST_DELAY,
                    ),
                )
            }),
        ])
        clearTimeout(deadline)
        if (!finished)
            await Promise.all([...bound].map((server) => server.stop(true)))
        // What the requests drained here left behind them.
        endHeld()
        if (LISTENING.server !== undefined && bound.has(LISTENING.server))
            LISTENING.server = undefined
        // 16.42 — a stopped app answers no `raw` call made outside every request.
        if (RPC_SERVER.raw === answerRaw) RPC_SERVER.raw = null
        bound.clear()
        // 7.21 — the signal says stop for the whole of the stop, `onStop` included, and no longer.
        try {
            await compose(inOrder(HOOKS.stops, booting), async () => {})(
                undefined,
            )
        } finally {
            renewStopSignal()
            // 36.18 — what the stop itself wrote is sent before the app is gone.
            try {
                await stopExporting()
            } finally {
                left?.()
            }
        }
    }

    /**
     * Binds a listener over `fetch` — `listen`'s, and the native app's network listener, whose
     * `guard` answers in the app's place or passes the request on, and sees each answer it sends.
     */
    const bind = async (
        options: Parameters<App['listen']>[0],
        guard: ListenerGuard | undefined,
    ): Promise<number | undefined> => {
        // The upgrade carries its request to `open`, where the connection is made over the socket.
        type Upgraded = {
            request: Request
            connection: MuxConnection | undefined
        }
        const serve = (
            port: number | undefined,
            tls: { cert: string; key: string } | undefined,
        ): Bun.Server<unknown> => {
            const secure = tls !== undefined
            return Bun.serve<Upgraded>({
                ...listenerOptions({ ...options, port }),
                ...(tls === undefined ? {} : { tls }),
                // 18.1, 37.3 — THE ONE MUX, upgraded where the app lane admitted it.
                fetch: async (request, server) => {
                    const refused = guard?.admit(request, secure)
                    if (refused !== undefined) return refused
                    noteWindowSeal(request)
                    // 22.12 — where it came from, for `request.ip` to answer.
                    RECEIVED_FROM.set(request, server.requestIP(request))
                    RECEIVED_BY.set(
                        request,
                        server as unknown as Bun.Server<unknown>,
                    )
                    const answered = await fetch(request)
                    if (admitsMux(request, answered, booted))
                        return upgraded(server, request, {
                            request,
                            connection: undefined,
                        })
                    return guard === undefined
                        ? answered
                        : guard.answered(answered, secure)
                },
                websocket: {
                    ...muxSocketOptions(),
                    open(socket) {
                        socket.data.connection = opened?.connect(
                            socket.data.request,
                            socket,
                        )
                    },
                    message(socket, raw) {
                        return socket.data.connection?.message(raw)
                    },
                    close(socket) {
                        socket.data.connection?.close()
                    },
                    // 18.30 — the streams waiting on the socket's buffer read on.
                    drain(socket) {
                        socket.data.connection?.drained()
                    },
                },
            }) as unknown as Bun.Server<unknown>
        }
        const files = options?.tls
        let tls = files === undefined ? undefined : await tlsIn(files)
        let server = serve(options?.port, tls)
        bound.add(server)
        // 42.9 — `server` outside a request answers what `listen` bound last; a guarded listener is
        // handed back only to a request it received.
        if (guard === undefined) LISTENING.server = server
        // 54.11 — ONCE THE PORT IS THIS APP'S: a port taken throws above, and a job started ahead of it
        // would have begun a run in an app that never opened. One mux however many listeners share it.
        opened ??= openMux()
        if (files === undefined) return server.port
        // 42.26 — A RENEWED CERTIFICATE IS SERVED BY A LISTENER BOUND AGAIN ON THE SAME PORT: bun's
        // `reload` keeps the certificate the server was made with. The old one stops accepting and
        // finishes what it is answering; a certificate that will not serve leaves the last one serving.
        unwatches.push(
            watchFiles([files.cert, files.key], () => {
                void (async () => {
                    const renewed = await tlsIn(files).catch(() => undefined)
                    if (
                        stopping ||
                        renewed === undefined ||
                        (renewed.cert === tls?.cert && renewed.key === tls.key)
                    )
                        return
                    const previous = server
                    const port = previous.port
                    void previous.stop()
                    bound.delete(previous)
                    try {
                        server = serve(port, renewed)
                        tls = renewed
                    } catch (thrown) {
                        reportUnexpected(thrown)
                        server = serve(port, tls)
                    }
                    bound.add(server)
                    if (LISTENING.server === previous) LISTENING.server = server
                })()
            }),
        )
        return server.port
    }

    const app = {
        fetch,
        run,
        // 42.9 — the socket, and what `server` hands back from then on.
        listen: async (options: Parameters<App['listen']>[0]) => {
            await bind(options, undefined)
        },
        openMux,
        stop,
        // 42.14.
        [Symbol.asyncDispose]: stop,
    }
    LISTEN_GUARDED.set(app, bind)
    return app
}

/**
 * What a listener's guard does with what it receives (38.340): answer a request in the app's place
 * — or pass it on, changed in place — and the app's answer, as the listener sends it. `secure` is
 * whether the listener serves https at the time.
 */
export type ListenerGuard = {
    admit(request: Request, secure: boolean): Response | undefined
    answered(response: Response, secure: boolean): Response
}

// The guarded bind of each app, which no `App` carries: a guard is the native app's network
// listener's alone (38.340), and the interface is what a host or a test binds.
const LISTEN_GUARDED = new WeakMap<
    App,
    (
        options: Parameters<App['listen']>[0],
        guard: ListenerGuard | undefined,
    ) => Promise<number | undefined>
>()

/** Binds a listener of `app` behind `guard`, as `App.listen` binds one with none, answering its port. 38.340. */
export function listenGuarded(
    app: App,
    options: Parameters<App['listen']>[0],
    guard: ListenerGuard,
): Promise<number | undefined> {
    const bind = LISTEN_GUARDED.get(app)
    if (bind === undefined)
        throw new Error('abide: this App was not made by createApp.')
    return bind(options, guard)
}

/** 42.26 — the certificate and key the files `files` names hold, read as text. */
async function tlsIn(files: {
    cert: string
    key: string
}): Promise<{ cert: string; key: string }> {
    const [cert, key] = await Promise.all([
        Bun.file(files.cert).text(),
        Bun.file(files.key).text(),
    ])
    return { cert, key }
}

/**
 * What a root rung is handed: the request, and what answers it, asked on the first read.
 *
 * 37.19 — LAZILY, because routing a request twice is a cost only an app whose root rungs read the
 * lane pays: the dispatch routes it again after them, and an app with none reads nothing here.
 */
class RootContext implements AppContext {
    readonly request: Request
    #sources: AppSources
    #lane: Lane | undefined = undefined
    constructor(sources: AppSources, request: Request) {
        this.#sources = sources
        this.request = request
    }
    get lane(): Lane {
        this.#lane ??= laneOf(this.#sources, this.request)
        return this.#lane
    }
}

/**
 * The answer with the headers every answer carries, and what was written through `response`.
 *
 * 21.1, 21.2 — ON EVERY ANSWER, a refusal and a 404 included. A `Response` whose headers are
 * immutable — one a handler got from `fetch` and returned — is copied rather than written to.
 *
 * 22.9 — AND WHAT WAS WRITTEN THROUGH `response`, laid over every answer here and nowhere else: a
 * lane builds its answer at the written status and leaves the headers to this.
 *
 * 21.24 — and where the worker keeps answers (`offline`), a sign-in or a sign-out has the browser's
 * own cache drop what it kept for the caller before, as the worker drops its copies (45.7).
 */
function stamp(answered: Response, offline: boolean): Response {
    let stamped = answered
    try {
        stamped.headers.set('x-content-type-options', 'nosniff')
    } catch {
        stamped = new Response(answered.body, answered)
        stamped.headers.set('x-content-type-options', 'nosniff')
    }
    // 21.10 — gathered before what was written through `response`, which overrides it.
    const timing = serverTiming()
    if (timing !== undefined) stamped.headers.set('server-timing', timing)
    const written = applyWritten(stamped.headers)
    if (offline && stamped.headers.has(PRINCIPAL_HEADER))
        stamped.headers.set('clear-site-data', '"cache"')
    const status = written !== 200 ? written : stamped.status
    if (status === 401 && !stamped.headers.has('www-authenticate'))
        stamped.headers.set('www-authenticate', challenge())
    // 17.8 — a failure nobody named a reason for is given its registered one.
    const statusText =
        stamped.statusText === '' && status >= 400
            ? (FAILURE_STATUS_TEXT[status] ?? '')
            : stamped.statusText
    if (status !== stamped.status || statusText !== stamped.statusText)
        stamped = new Response(stamped.body, {
            status,
            statusText,
            headers: stamped.headers,
        })
    const traced = traceResponse()
    if (traced !== undefined) stamped.headers.set('traceresponse', traced)
    return stamped
}

/**
 * 21.26 — what a 401 says it would take: a principal seal as the request's bearer (26.28), at this
 * app's origin — and, RFC 6750 3.1, that the one the request carried was not taken, where it carried one.
 */
function challenge(): string {
    const asked = currentRequestScope()?.request
    if (asked === undefined) return 'Bearer realm="abide"'
    const realm = `Bearer realm="${ownOrigin(asked.url)}"`
    return bearerOf(asked) === undefined
        ? realm
        : `${realm}, error="invalid_token"`
}

/**
 * `answered`, beating where it is an event stream, and holding its request's scope until it ends.
 *
 * 16.57 — EVERY `text/event-stream`, whoever wrote it: an sse body, a followed value, a pairing's
 * stream, a `Response` a handler built itself. 16.23 — and the hold is what keeps the last of those
 * from being reaped once `fetch` returns, where nothing else outlives it.
 */
function beating(answered: Response): Response {
    // The type first: reading `body` turns a string answer into a stream.
    if (
        framingOf(answered.headers.get('content-type')) !== 'sse' ||
        answered.body === null
    )
        return answered
    return new Response(heldBody(answered.body, holdScope(), true), answered)
}

/**
 * The request with the mount taken off its address, where it is under the mount — or the redirect
 * to the mount's root, where it asked for the mount with a `/` after it.
 *
 * 16.10 — A REQUEST UNDER THE MOUNT IS ANSWERED AS THE ADDRESS BELOW IT; one that is not — a proxy
 * that already took the prefix off — is answered as it came.
 *
 * 19.17 — THE MOUNT'S ROOT IS `/docs`, as `url('/')` writes it, and `/docs/` is sent there so the
 * root has one address. Every address abide writes is absolute under the mount, so none resolves
 * against the page's.
 */
function belowMount(request: Request, mount: string): Request | Response {
    if (mount === '') return request
    const url = new URL(request.url)
    // A PATH RATHER THAN A URL: the origin this request names is the one it reached, which behind
    // a proxy is not the one the browser asked.
    if (url.pathname === `${mount}/`)
        return new Response(null, {
            status: 308,
            headers: { location: `${mount}${url.search}` },
        })
    const below = unmountedFrom(mount, url.pathname)
    if (below === undefined || below === url.pathname) return request
    url.pathname = below
    return new Request(url, request)
}

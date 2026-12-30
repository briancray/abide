// 38.4 — `abide dev`: the project, watched, with the app kept up across every save. What is here
// is the LISTENER and nothing else (38.14): the socket is bound once in this process and survives
// every reload, so a browser holding a connection open meets a server that is still there when
// the app behind it has been thrown away and rebuilt.
//
// 18.1 — THE APP'S MUX IS HELD HERE TOO, and its frames relayed: the browser's web socket is bound
// in this process, tagged with a connection id, and the app's mux answers each frame through it.
// A reload closes these with the reload client's, and a follower reconnects naming the version it
// holds (18.9), so the rebuilt app sends it only what moved.
//
// THE COMPILE IS HERE AND THE APP IS THERE. The compiler stays loaded in this process across every
// reload, where a compiler imported into each new app cost 4.5 s a save against the 80 ms the
// compile takes — and the clause asks for the APP to be in the child, which the compiler is not.
//
// 38.15 — A RELOAD IS A NEW PROCESS, not a module cache to invalidate. An app leaves things behind
// that no invalidation reaches — a timer, a `share`, a module that ran once, and bun's own memory of
// a file it failed to find — and a process is the one boundary that takes all of them with it. Every live socket is force-closed with it, which
// is also the whole of the reload protocol: the reload client reconnects and reloads, so nothing
// here has a message to send.

import { mkdir } from 'node:fs/promises' // bun exposes no directory creation of its own
import { dirname, resolve } from 'node:path' // bun exposes no path helpers of its own

import { compilationOf, compileApp } from '#compiler/compileApp.ts'
import { printDiagnoses } from '#compiler/Diagnostics.ts'
import { KeptChecker } from '#compiler/KeptChecker.ts'
import {
    DEV_ADDRESS,
    DEV_DEVELOP_ADDRESS,
    DEV_OPEN_ADDRESS,
    DEV_WINDOW_ADDRESS,
} from '#shared/ADDRESSES.ts'
import {
    type Build,
    BUILDS,
    isNativeBuild,
    windowed as isWindowed,
} from '#shared/BUILDS.ts'
import { messageOf } from '#shared/messageOf.ts'
import { DEV_MENU_BAR_ICONS, launcherFile } from '#shared/NATIVE_FILES.ts'
import { randomToken } from '#shared/randomToken.ts'

import { ABIDE_DIRECTORY } from './ABIDE_DIRECTORY.ts'
import type { Compilation } from './abideModules.ts'
import { developed, type DevelopFolders } from './appData.ts'
import { publishedUnder } from './appTree.ts'
import { packageUnder } from './config.ts'
import { DEFAULT_PORT } from './DEFAULT_PORT.ts'
import { DEV_WINDOW_HEADER } from './DEV_WINDOW_HEADER.ts'
import { devHost } from './devHost.ts'
import { DevLibraries } from './DevLibraries.ts'
import type { FromWorker, ToWorker } from './devWorker.ts'
import type { Launcher } from './launcherOptions.ts'
import {
    listenerOptions,
    muxSocketOptions,
    sendOrClose,
    upgraded,
} from './muxUpgrade.ts'
import { windowCookie } from './nativeWindow.ts'
import { opened } from './opened.ts'
import { placeOf, TOOLCHAIN_OUTPUTS } from './placement.ts'
import { plainAnswer } from './plainAnswer.ts'
import type { ReceivedFrom } from './requestScope.ts'
import { type Admission, askOver } from './responseRelay.ts'
import { rustLibrary } from './rustLibrary.ts'
import { SETTLE_MILLISECONDS } from './SETTLE_MILLISECONDS.ts'
import { UNVERSIONED } from './UNVERSIONED.ts'
import { webView2Loader } from './webView2Loader.ts'

/** What `abide dev` serves, and where. */
export type DevOptions = {
    /**
     * The app's source root — where its pages sit, and the tree that is watched — as its real path
     * (`appRoot`), which is how the bundler names what it built.
     */
    root: string
    port?: number | undefined
    /** 38.136 — the interface the listener binds, every one where `undefined`. */
    hostname?: string | undefined
    /** 38.267 — the build served; the caller names it, from `defaultBuild` where the command named none. */
    build: Build
    /** 38.258 — `--headless`: the Mac build served with no window on it. */
    headless?: boolean | undefined
    /**
     * 38.275 — a port another build of this `abide dev` took, which this one, named no port,
     * looks for a free one above.
     */
    above?: number | undefined
    /** 16.140 — the origin of the web build this `abide dev` serves, which every other build's stand-ins reach. */
    web?: string | undefined
}

// The app's process, spoken to in its own protocol.
type DevWorker = {
    postMessage(message: ToWorker): void
    terminate(): void
}

/** What the listener hands `abide dev`'s native window (`devWindow`), as JSON in `ABIDE_DEV_WINDOW`. */
export type DevWindow = {
    /** 38.87 — the name the app shows, as its app answered it. */
    name: string
    version: string
    /** 38.80 — what the app's `onLauncher` answered as it first booted. */
    options: Launcher
    /** Where the listener answers, without a trailing `/`. */
    origin: string
    /** 44.79 — the window's credential, which the listener hands it in a cookie. */
    credential: string
    /** 38.166 — the public files the menu bar extra may be drawn from, by address. */
    icons: [string, string][]
    /** 38.301 — the Develop menu, and whether it pulls from production. */
    develop: { production: boolean }
}

type Compiled = {
    compilation: Compilation
    /** The public files the compile's walk found (`appFiles`), which the worker answers. */
    published: Map<string, string>
    failure: string
    /** 38.82 — `src/macos/launcher.abide`'s path where it paints, read under `--macos` alone. */
    launcher: string | undefined
}

const LAST_DEV_PORT = 3099

// An app-mux socket's data: the id the worker knows its connection by, and what `Mux.connect` reads
// off the upgrade. `undefined` on the reload client's.
type Carried =
    | {
          connection: number
          url: string
          headers: [string, string][]
          from: ReceivedFrom
          signedIn: Admission['signedIn']
      }
    | undefined

/**
 * `abide dev`'s listener, compiling the app here and serving it from a child process.
 *
 * The child is replaced on every save; the listener's bound socket outlives it.
 */
export async function serveDev(
    options: DevOptions,
): Promise<Bun.Server<undefined>> {
    const made: Build = options.build
    // 38.24, 38.35 — every request, asked of the worker there is and streamed back a chunk per read.
    // 16.23 — a request's idle timeout set on the request bun handed this listener.
    const relay = askOver((request, seconds) =>
        served?.timeout(request, seconds),
    )
    // Every socket this listener holds: the reload client's, with no data, and the app mux's, carrying
    // the connection id the worker knows it by.
    const sockets = new Set<Bun.ServerWebSocket<Carried>>()
    const muxed = new Map<number, Bun.ServerWebSocket<Carried>>()
    let nextConnection = 0
    let worker: DevWorker | undefined
    let ready = false
    // 38.41 — A WORKER THAT DIED BEFORE IT WAS READY is not opened again until the project changes:
    // what killed it is in the source, so a new one dies the same way, and each death closes the
    // reload client's socket — the page reloads, meets the next death, and reloads again, forever.
    // Until a save, every request is answered with this.
    let died: string | undefined
    let served: Bun.Server<Carried> | undefined

    // ONE COMPILE AT A TIME, and the worker is started from the LAST one. A save landing while a
    // compile runs marks it stale rather than starting a second: two in flight each started a
    // worker, the one finishing second overwrote the first without terminating it, and where the
    // older compile finished last it was the one that served.
    let compiling: Promise<void> | undefined
    let stale = false
    // The command is ending: what a compile in flight or a save just heard would open is not.
    let closing = false

    // THE CHECKER IS KEPT ACROSS SAVES, and what the watcher saw move since the last compile is
    // what it is told (`KeptChecker`). On the docs app a save reached the next answer in 182 ms
    // opening a checker per compile and 86 ms keeping one; kept, it re-reads only what moved.
    //
    // 38.4 — THE PROJECT, WATCHED, by the checker's own recursive watcher over the source root: the
    // pages, the layouts, the stylesheets and every `public` directory are all under it, and every
    // one of them is something the worker read at boot. IT IS NOT UNREFFED. It holds the process
    // open, which is what a command that IS a server wants: the only ways out of `abide dev` are a
    // signal and a throw, exactly as for a served build.
    //
    // 38.275 — AND NO OTHER BUILD'S DIRECTORY, whose files this build never holds: a save there
    // reloads the build that has it, alone. Nor what a toolchain writes in the source, which no
    // build reads (`TOOLCHAIN_OUTPUTS`).
    const checker = new KeptChecker(
        options.root,
        moved,
        undefined,
        [...BUILDS.filter((build) => build !== made), ...TOOLCHAIN_OUTPUTS].map(
            (directory) => `${options.root}/${directory}`,
        ),
    )
    // 38.99 — ABIDE'S OWN SOURCE IS THE APP'S TOO where it runs from a checkout rather than from an
    // install, as the docs app runs it from this repository: each worker loads the runtime afresh,
    // so a change to it is a change to what the app serves. An install never changes under a
    // running command, so it is not watched. The compiler is loaded here, once, so a change to it
    // still takes a restart of the command to reach the next compile.
    if (!ABIDE_DIRECTORY.includes('/node_modules/'))
        checker.watch(`${ABIDE_DIRECTORY}src/`, true)

    // 38.237 — the Mac build's libraries, which no other build carries.
    const libraries =
        made === 'macos' ? new DevLibraries(options.root) : undefined
    // 38.263 — the bundle the app and the window run as, where there is native code or a window to
    // ask the platform for a permission: brought up to date by each compile, as the libraries are.
    let host: string | undefined
    // The name the app last said it shows, which the bundle is named by from the compile after.
    let shown: string | undefined

    /** `entry`, run by bun as itself, or as the bundle `host` names (`disclaimedExec`). */
    function hosted(entry: string): string[] {
        const path = Bun.fileURLToPath(new URL(entry, import.meta.url))
        if (host === undefined) return [process.execPath, path]
        return [
            process.execPath,
            Bun.fileURLToPath(new URL('./disclaimedExec.ts', import.meta.url)),
            host,
            path,
        ]
    }

    // 38.258, 38.260 — `--macos`'s window, its credential, and the public files of the compile
    // that last opened a worker, which the window's menu bar extra is drawn from.
    const windowed = isWindowed(made, options.headless === true)
    const credential = windowed ? randomToken(16, 'hex') : ''
    let window: Bun.Subprocess | undefined
    let waiting: Parameters<typeof openWindow>[0] | undefined
    // 38.301 — what the last worker to boot said the Develop menu works on.
    let developing: DevelopFolders | undefined
    let published = new Map<string, string>()

    async function reopen(): Promise<void> {
        let compiled: Compiled
        do {
            stale = false
            compiled = await compile()
        } while (stale)
        compiling = undefined
        if (!closing) open(compiled)
    }

    // A compile that threw is sent IN rather than thrown here: 38.4 keeps the app up, so what a
    // failure changes is what the worker serves. The throw drops the checker (`KeptChecker.run`).
    async function compile(): Promise<Compiled> {
        try {
            // 38.313, 38.315 — either build's crate, before the compile types its `.rs` imports, and
            // the Mac build's Swift package beside it; a save that moved nothing under either runs
            // no cargo and no swift build.
            await Promise.all([rustLibrary(options.root), libraries?.rebuild()])
            const compiled = await checker.run((live) =>
                // 38.268 — the build served.
                compileApp(options.root, live, made),
            )
            // 14 and 32.14 — what the compiler has to say, on every compile.
            printDiagnoses(compiled.warnings, console.warn)
            watchDependencies(compiled.files)
            host =
                windowed || libraries?.directory !== undefined
                    ? await devHost(options.root, shown)
                    : undefined
            // 38.373 — WebView2's loader, which the Windows window opens from abide's cache.
            if (windowed && made === 'windows') await webView2Loader()
            return {
                compilation: compilationOf(compiled),
                published: compiled.published,
                failure: '',
                launcher:
                    windowed && compiled.launcherPaints && isNativeBuild(made)
                        ? `${options.root}/${launcherFile(made)}`
                        : undefined,
            }
        } catch (thrown) {
            const failure = messageOf(thrown)
            if (!closing) console.error(`abide dev: ${failure}`)
            return {
                compilation: {
                    files: {},
                    rpcFiles: {},
                    modules: {},
                    tables: {},
                    workers: {},
                    classes: [],
                    build: made,
                },
                published: new Map(),
                failure,
                launcher: undefined,
            }
        }
    }

    // A move the checker's watchers heard, and the replacement it schedules.
    let settling: ReturnType<typeof setTimeout> | undefined
    function moved(): void {
        if (closing) return
        if (settling !== undefined) clearTimeout(settling)
        settling = setTimeout(replace, SETTLE_MILLISECONDS)
    }

    // 38.99 — A DEPENDENCY'S `.abide` IS THE APP'S TOO, and a linked package's lies outside the root's
    // watcher: each directory one was compiled from is watched once, for the session.
    function watchDependencies(files: Compilation['files']): void {
        for (const relative of Object.keys(files))
            if (placeOf(relative) === 'dependency')
                checker.watch(dirname(resolve(options.root, relative)))
    }

    // The worker, compiled and answering.
    function open({
        compilation,
        published: compiledPublished,
        failure,
        launcher,
    }: Compiled): void {
        published = compiledPublished
        // 38.14 — A PROCESS, NOT A THREAD, for the header's reason: bun remembers a file it failed
        // to find for the life of the process, and a thread inherits the miss.
        //
        // THE ENVIRONMENT AS IT STANDS, `NODE_ENV` included (36.3): the child is handed what this
        // process holds now rather than what it started with. `advanced` carries an `ArrayBuffer`.
        const child = Bun.spawn(hosted('./devWorker.ts'), {
            // 38.237 — and the app's native libraries, where it has any.
            env: {
                ...process.env,
                ABIDE_LIBRARY_DIR: libraries?.directory,
                ABIDE_DEV_HOST: host,
                // 38.324 — `isDev()`, and the build it reads beside it ahead of `enterApp`: the Mac
                // build under `abide dev` is an app of its own (38.276).
                ABIDE_DEV: '1',
                ABIDE_BUILD: made,
                ABIDE_DEV_WEB_URL: options.web,
            },
            stdio: ['inherit', 'inherit', 'inherit'],
            serialization: 'advanced',
            ipc(message: FromWorker) {
                if (message.kind === 'ready') {
                    ready = true
                    muxOptions = message.muxOptions
                    if (message.name !== undefined) shown = message.name
                    served?.reload(serving(undefined))
                    if (message.native !== undefined) {
                        developing = message.native.develop
                        openWindow(message.native)
                    }
                } else if (message.kind === 'socket-send')
                    sendOrClose(muxed.get(message.connection), message.text)
                else relay.take(message)
            },
            // 38.41 — AN APP THAT EXITS ON ITS OWN is replaced, and says so: a listener still
            // forwarding to it leaves every tab hanging.
            onExit() {
                if (worker !== started) return
                // 38.41 — the request in hand may be what ended it, so none is asked again.
                relay.endAll('abide dev: the app exited', false)
                if (!ready) {
                    died =
                        'abide dev: the app exited before it was ready. Fix what it printed, and save to start it again.'
                    console.error(died)
                    worker = undefined
                    relay.replace(undefined)
                    return
                }
                console.error('abide dev: the app exited, so it was restarted')
                replace()
            },
        })
        const started: DevWorker = {
            // A message to a process already gone is one nobody would answer; its exit says so.
            postMessage(message) {
                if (!child.killed && child.exitCode === null)
                    child.send(message)
            },
            // 38.96 — SIGTERM, which the worker answers by hanging up what it is answering; a worker
            // wedged in a loop never reads it, so a second later it is killed outright.
            terminate() {
                child.kill()
                setTimeout(() => child.kill('SIGKILL'), 1000).unref()
            },
        }
        worker = started
        started.postMessage({
            kind: 'start',
            root: options.root,
            compilation,
            published: compiledPublished,
            failure,
            window: credential,
            launcher,
        })
        // The worker holds every request behind its own compile, so what waited for one only had
        // to wait for it to EXIST.
        relay.replace(started)
    }

    // 38.15 — THE REPLACEMENT. The old worker is terminated, every socket it could still be
    // answering is force-closed, and the new one is opened. The order matters: a socket closed
    // after the new worker is up is a reload client that reconnects to a server still compiling.
    //
    // 38.24 — A REQUEST IN FLIGHT IS RE-ASKED rather than failed. Failing it serves a reader a
    // network error for asking while somebody saved, and during a regeneration of a whole docs
    // tree that is every request; re-asked, they wait and get the app the source now says.
    function replace(): void {
        if (closing) return
        halt()
        if (compiling !== undefined) stale = true
        else compiling = reopen()
    }

    // The worker terminated, and every socket and response it could still be answering ended.
    function halt(): void {
        died = undefined
        ready = false
        worker?.terminate()
        worker = undefined
        relay.replace(undefined)
        for (const socket of sockets) socket.terminate()
        sockets.clear()
        muxed.clear()
        relay.endAll('abide dev replaced the app mid-response', true)
    }

    // 38.301 — THE DEVELOP MENU'S ACTIONS, asked by the window's process with its credential: the app
    // stopped, its data folder emptied or replaced (38.296, 38.299), and the app started again on it.
    // Show Data Folder leaves the app as it is. Each answers the sentence the window shows.
    async function develop(
        request: Request,
        action: string,
    ): Promise<Response> {
        if (
            !windowed ||
            request.method !== 'POST' ||
            request.headers.get(DEV_WINDOW_HEADER) !== credential
        )
            return plainAnswer('not found', 404)
        const folders = developing
        if (folders === undefined)
            return plainAnswer('The app has not started yet.', 200)
        if (action === 'showData') {
            await mkdir(folders.dev, { recursive: true })
            opened(folders.dev)
            return plainAnswer(folders.dev, 200)
        }
        let told: string
        try {
            told = await developed(action, folders, halt)
        } catch (thrown) {
            told = messageOf(thrown)
        }
        // Started again whatever happened, so a pull that failed leaves the app running as it was.
        if (worker === undefined) replace()
        return plainAnswer(told, 200)
    }

    // 38.258, 38.259 — THE WINDOW OPENS ONCE, on the first app that boots, and stays: a save
    // reloads its page through the reload client as it would a browser's. It is a process of its
    // own (`devWindow` says why), and it and the command end together (38.262).
    function openWindow(
        native: NonNullable<Extract<FromWorker, { kind: 'ready' }>['native']>,
    ): void {
        if (window !== undefined || closing) return
        if (served === undefined) {
            waiting = native
            return
        }
        const icons: [string, string][] = []
        const paths = publishedUnder(options.root, published)
        for (const [address] of DEV_MENU_BAR_ICONS) {
            const path = paths.get(address.slice(1))
            if (path !== undefined) icons.push([address.slice(1), path])
        }
        const given: DevWindow = {
            name: native.name,
            version: packageUnder(options.root).version ?? UNVERSIONED,
            options: native.options,
            origin: served.url.origin,
            credential,
            icons,
            // 38.301 — production only where the app's builds answer alike, as the worker found.
            develop: { production: native.develop.production !== undefined },
        }
        window = Bun.spawn(hosted('./devWindow.ts'), {
            env: {
                ...process.env,
                ABIDE_DEV_WINDOW: JSON.stringify(given),
                ABIDE_DEV_HOST: host,
            },
            stdio: ['ignore', 'inherit', 'inherit'],
            onExit() {
                if (!closing) process.kill(process.pid, 'SIGINT')
            },
        })
    }

    // 38.260 — THE WINDOW'S CREDENTIAL, handed to it in a cookie at the address only it was told;
    // and 38.261, the launcher page's forms led back to the app — answered without a window too,
    // as the page they are on is.
    function windowAnswer(asked: string): Response {
        const handing =
            windowed && asked === `${DEV_WINDOW_ADDRESS}/${credential}`
        if (asked !== DEV_OPEN_ADDRESS && !handing)
            return plainAnswer('not found', 404)
        const headers = new Headers({
            location: '/',
            'cache-control': 'no-store',
        })
        if (handing) headers.set('set-cookie', windowCookie(credential))
        return new Response(null, { status: 303, headers })
    }

    compiling = reopen()
    await compiling

    // THE CHECKER AND THE WORKER GO WITH THE COMMAND. Each is a process of its own, and an app with
    // no tsconfig holds a temporary project on disk for as long as the checker is open. The worker
    // is told directly rather than left to its `disconnect`, which a worker busy inside a build
    // reads only when the build lets go — orphaned until then. The signal is raised again once every
    // build's checker is closed (`closeOnSignal`), so the command still ends the way that signal ends
    // a process.
    closeOnSignal(() => {
        closing = true
        clearTimeout(settling)
        // Let go first, as `replace` does: a worker still named here that exits is taken for one that
        // crashed, and a new one opened with the checker this is closing.
        const ended = worker
        worker = undefined
        ended?.terminate()
        window?.kill()
        return checker.close()
    })

    // 18.28 — THE MUX'S LIMITS ARE THE APP'S CONFIGURATION, and so the worker's to resolve: each
    // worker reports them on `ready` and the listener is reloaded with them, or `abide dev` would
    // hold a socket to a limit `onConfig` moved in production and not here. Bun applies a reload's
    // `maxPayloadLength` to every connection opened after it.
    let muxOptions = muxSocketOptions()
    const serving = (port: number | undefined): Bun.Serve.Options<Carried> => ({
        // 16.54, as `App.listen` lifts it: the worker behind this is where the ceiling is read.
        ...listenerOptions({ port, hostname: options.hostname }),
        async fetch(request, listening) {
            const asked = new URL(request.url).pathname
            // THE MUX STANDS UNDER THE MOUNT, which is the app's configuration and so the worker's to
            // read: every upgrade but the reload client's is asked of it, and the worker says
            // whether it is the mux's (`muxUpgrade`) — a status alone is not, since any rung at any
            // address can answer one.
            const mux =
                asked !== DEV_ADDRESS &&
                request.headers.get('upgrade') === 'websocket'
            // 22.12 — the peer, which only this process can see, crosses with the request.
            const from = listening.requestIP(request)
            if (asked.startsWith(`${DEV_DEVELOP_ADDRESS}/`))
                return develop(
                    request,
                    asked.slice(DEV_DEVELOP_ADDRESS.length + 1),
                )
            if (asked.startsWith(`${DEV_WINDOW_ADDRESS}/`))
                return windowAnswer(asked)
            if (died !== undefined && asked !== DEV_ADDRESS)
                return plainAnswer(died, 500)
            if (!mux && asked !== DEV_ADDRESS) return relay.ask(request, from)
            // 37.3 — THE MUX'S UPGRADE IS ASKED OF THE APP FIRST, whose lane runs in the worker.
            let admission: Admission | undefined
            if (mux && ready) {
                const answered = await relay.ask(request, from)
                admission = relay.admitted(answered)
                if (admission === undefined) return answered
            }
            // NOT WHILE THE APP IS COMPILING. The reload client and the browser's mux both read a
            // refusal as "still rebuilding" and retry, which is what keeps a reload from racing
            // the worker it is meant to show.
            if (!ready) return plainAnswer('rebuilding', 503)
            let data: Carried
            if (mux) {
                nextConnection += 1
                data = {
                    connection: nextConnection,
                    url: request.url,
                    headers: [...request.headers.entries()],
                    from,
                    signedIn: admission?.signedIn,
                }
            }
            return upgraded(listening, request, data)
        },
        websocket: {
            ...muxOptions,
            open(socket) {
                // A RELOAD LANDED between the upgrade and this open: the worker it was meant for is
                // gone and the next one would never hear of it, so it is closed and retried instead.
                if (!ready) {
                    socket.terminate()
                    return
                }
                sockets.add(socket)
                const carried = socket.data
                if (carried === undefined) return
                muxed.set(carried.connection, socket)
                worker?.postMessage({ kind: 'socket-open', ...carried })
            },
            close(socket) {
                sockets.delete(socket)
                const carried = socket.data
                if (carried === undefined) return
                // A socket a reload terminated is the old worker's, and the new one never knew it.
                if (muxed.delete(carried.connection))
                    worker?.postMessage({
                        kind: 'socket-close',
                        connection: carried.connection,
                    })
            },
            // The reload client says nothing; an app socket's frames go to the mux in the worker.
            message(socket, text) {
                const carried = socket.data
                if (carried === undefined) return
                worker?.postMessage({
                    kind: 'socket-message',
                    connection: carried.connection,
                    text: String(text),
                })
            },
        },
    })
    const listen = (port: number | undefined) =>
        Bun.serve<Carried>(serving(port))

    // 38.64 — A PORT SOMEONE NAMED IS THE PORT, and one taken is the failure. `Bun.serve` given
    // none reads `PORT` itself.
    served =
        options.above !== undefined
            ? listenOnFirstFree(listen, options.above + 1)
            : options.port !== undefined || process.env.PORT
              ? listen(options.port)
              : listenOnFirstFree(listen, DEFAULT_PORT)
    // A worker that was ready before there was a listener to point the window at.
    if (waiting !== undefined) openWindow(waiting)
    return served as unknown as Bun.Server<undefined>
}

// 38.275 — EVERY BUILD'S CLOSE, on the first signal: the command ends once all of them have closed,
// where a handler per build raising the signal again ended it with the other's checker still open.
const CLOSES: (() => Promise<void>)[] = []

function closeOnSignal(close: () => Promise<void>): void {
    if (CLOSES.length === 0)
        for (const signal of ['SIGINT', 'SIGTERM'] as const)
            process.once(signal, () => {
                void Promise.allSettled(CLOSES.map((each) => each())).finally(
                    () => process.kill(process.pid, signal),
                )
            })
    CLOSES.push(close)
}

// 38.63 — NAMED BY NOBODY, the first free port from 3000. A port taken is the next one tried, and
// any other failure is the failure.
function listenOnFirstFree<Listener>(
    listen: (port: number) => Listener,
    from: number,
): Listener {
    for (let port = from; ; port += 1)
        try {
            return listen(port)
        } catch (thrown) {
            if (
                (thrown as { code?: unknown }).code !== 'EADDRINUSE' ||
                port - from === LAST_DEV_PORT - DEFAULT_PORT
            )
                throw thrown
        }
}

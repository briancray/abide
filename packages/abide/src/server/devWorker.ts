// 38.14 — THE APP, IN A CHILD PROCESS. Everything an app's own code touches is in here: the modules
// it compiled to, the client bundle, and the render. The listener is the parent (`serveDev`), so
// replacing this process is how a reload happens and nothing an app left behind — a module in the
// registry, a timer, a `share`, a file bun once failed to find — survives one.
//
// THE COMPILER IS NOT THE APP, and it stays outside: `serveDev` compiles and sends the modules
// in, so the compiler is loaded once for every reload — `serveDev` says what that saves.
//
// NOTHING IS WRITTEN TO DISK (38.16). The compilation arrives as text and is served through the one
// plugin a served build serves a build's through (`abideModules`): at runtime for the server modules
// this worker imports, and in the bundle a browser fetches — each `.abide` at its own path, so a
// module's imports resolve from the source that wrote them in either.
//
// A REQUEST ARRIVES AS A MESSAGE, and its answer leaves as a head and then a chunk per pull (38.35,
// 38.36) — `responseRelay`'s worker half, `serveOver`.
//
// 18.1, 18.3 — AND SO DOES A SOCKET. The listener holds the browser's web socket, which has to
// outlive this worker; what crosses is each frame, tagged with the connection it came over, and
// what goes back is each frame this worker's mux sends. The mux is the one a served build runs.

import {
    DEV_ADDRESS,
    DEV_LAUNCHER_ADDRESS,
    DEV_OPEN_ADDRESS,
} from '#shared/ADDRESSES.ts'
import { build } from '#shared/build.ts'
import { isNativeBuild } from '#shared/BUILDS.ts'
import { escapeText } from '#shared/escapeText.ts'
import { messageOf } from '#shared/messageOf.ts'
import { ICON_ADDRESSES, launcherFile } from '#shared/NATIVE_FILES.ts'

import type { Compilation } from './abideModules.ts'
import type { AppSources } from './answerRequest.ts'
import type { Mux, MuxConnection } from './answerSocket.ts'
import { type DevelopFolders, developFolders } from './appData.ts'
import { publishedUnder } from './appTree.ts'
import { serveLocally } from './bridgeRelay.ts'
import { isSplit } from './buildsOf.ts'
import {
    bundleServer,
    type ClientBundle,
    clientBundle,
    type ServedFile,
} from './clientBundle.ts'
import { APP_PACKAGE, derived, publicUrl, shownName } from './config.ts'
import { configFields } from './configFields.ts'
import { bootApp, type BootedApp } from './createApp.ts'
import { keepServing } from './faultPolicy.ts'
import { HOOKS, inOrder } from './hooks.ts'
import {
    launchAnswer,
    launchDocument,
    type LaunchModule,
} from './launchAnswer.ts'
import { type Launcher, launcherOf } from './launcherOptions.ts'
import { type Manifest, NO_MANIFEST } from './manifestOf.ts'
import { admitsMux, muxSocketOptions } from './muxUpgrade.ts'
import {
    ADMITTED_AS,
    LISTENING,
    RECEIVED_FROM,
    type ReceivedFrom,
} from './requestScope.ts'
import {
    type Admission,
    describe,
    type FromRelay,
    serveOver,
    type ToRelay,
} from './responseRelay.ts'
import { appSources, serveApp } from './servedApp.ts'
import { UNCACHED } from './UNCACHED.ts'
import { withAbideSources } from './withAbideSources.ts'

// The reload client, which the worker serves and every document it answers loads.
const RELOAD_CLIENT_ADDRESS = `${DEV_ADDRESS}/client.js`

/**
 * A message from the listener to this worker.
 *
 * 38.14 — WHAT CROSSES BETWEEN THE LISTENER AND THIS WORKER, one union per direction. In: the app
 * compiled (and what stopped it compiling, where something did), a request, a pull or cancel of
 * its body, and each browser web socket's frames for the mux.
 */
export type ToWorker =
    | {
          kind: 'start'
          root: string
          compilation: Compilation
          /** Every public file, to its address, as the compile's walk found them. */
          published: Map<string, string>
          failure: string
          /** 44.79 — `abide dev --macos`'s window credential, `''` under `abide dev` alone. */
          window: string
          /** 38.82 — `src/macos/launcher.abide`'s path, where it paints. */
          launcher: string | undefined
      }
    | ToRelay
    | {
          kind: 'socket-open'
          connection: number
          url: string
          headers: [string, string][]
          from: ReceivedFrom
          signedIn: Admission['signedIn']
      }
    | { kind: 'socket-message'; connection: number; text: string }
    | { kind: 'socket-close'; connection: number }

/**
 * A message from this worker to the listener.
 *
 * Out: ready, a frame the mux sends a browser, and what answers a request (`FromRelay`).
 */
export type FromWorker =
    | {
          kind: 'ready'
          muxOptions: ReturnType<typeof muxSocketOptions>
          /** 38.258 — what `abide dev --macos`'s window opens with; `undefined` without one, or before the app boots. */
          native:
              | {
                    name: string
                    options: Launcher
                    /** 38.301 — the folders the Develop menu works on, and the production it pulls from. */
                    develop: DevelopFolders
                }
              | undefined
          /** 38.263 — the name the app shows, which its bundle is named by; `undefined` before it boots. */
          name: string | undefined
      }
    | { kind: 'socket-send'; connection: number; text: string }
    | FromRelay

/**
 * Sends a message to the listener.
 *
 * 38.14 — over bun's IPC: this is its child process (`serveDev` says why a process).
 */
function toListener(message: FromWorker): void {
    process.send?.(message)
}

// THE COMPILE, AS SOMETHING TO WAIT ON. A request that arrives while the worker is still
// compiling has to wait for the app rather than be told there is none: the listener forwards
// every request to the CURRENT worker the moment it replaces one, so without this the first
// request after a save is answered with the failure document for a failure that never happened.
let opening: Promise<void> | undefined

let app: BootedApp | undefined
// 18.1 — the mux over this worker's handlers, and each connection the listener holds.
let mux: Mux | undefined
// What the mux carries, which `admitsMux` reads: an app with no handler has no mux to open.
let carried: AppSources | undefined
const CONNECTIONS = new Map<number, MuxConnection>()
// What stopped the app compiling, kept rather than thrown: 38.4 keeps the server up and 38.17
// keeps it up through a bundle that failed, so the failure is something to SERVE.
let failure = ''

// Each request the listener sends, answered by the app this worker booted.
const relay = serveOver(
    { postMessage: toListener },
    {
        async fetch(request, from) {
            // 22.12 — where the listener received it from, which is not this process.
            RECEIVED_FROM.set(request, from)
            await opening
            return app === undefined
                ? failedDocument(failure)
                : await app.fetch(request)
        },
        admits: (request, response) =>
            carried !== undefined && admitsMux(request, response, carried)
                ? { signedIn: ADMITTED_AS.get(request) }
                : undefined,
        failed: failedDocument,
        failureMarkup,
    },
)

// 16.23 — THE LISTENER HOLDS THE CONNECTION, so a request's idle timeout is set there, on
// the request bun handed it.
LISTENING.timeout = relay.timeout

// EVERY REQUEST IN FLIGHT HANGS UP WITH THIS WORKER, as each would with a served build's process: a
// handler that spawned under `request().signal` takes its child down, where an exit alone left it
// running under launchd. The listener ends this worker on every reload, and its own end — killed
// rather than ended — is a disconnect.
function hangUpAndExit(): void {
    relay.hangUpAll()
    process.exit(0)
}
process.on('disconnect', hangUpAndExit)
process.on('SIGTERM', hangUpAndExit)
// A terminal's Ctrl-C reaches the whole process group, this process with it.
process.on('SIGINT', hangUpAndExit)

keepServing()

process.on('message', (message: ToWorker) => void receive(message))

async function receive(message: ToWorker): Promise<void> {
    if (message.kind === 'start') {
        opening = open(message)
        await opening
        toListener({
            kind: 'ready',
            muxOptions: muxSocketOptions(),
            // An app that did not boot has neither, and the window waits for one that does.
            native:
                message.window === '' || app === undefined
                    ? undefined
                    : nativeWindow(message.root),
            name: app === undefined ? undefined : shownName(),
        })
        return
    }
    if (
        message.kind === 'request' ||
        message.kind === 'pull' ||
        message.kind === 'cancel'
    )
        return relay.take(message)
    await opening
    if (message.kind === 'socket-open') {
        const numbered = message.connection
        const upgrade = new Request(message.url, { headers: message.headers })
        RECEIVED_FROM.set(upgrade, message.from)
        ADMITTED_AS.set(upgrade, message.signedIn)
        const connection = mux?.connect(upgrade, {
            send(text: string) {
                toListener({
                    kind: 'socket-send',
                    connection: numbered,
                    text,
                })
            },
            // NOTHING TO CLOSE: the listener holds the browser's socket, and it outlives this
            // worker (38.14). Nothing here stops the mux, either.
            close() {},
        })
        if (connection !== undefined) CONNECTIONS.set(numbered, connection)
        return
    }
    const connection = CONNECTIONS.get(message.connection)
    if (connection === undefined) return
    if (message.kind === 'socket-message')
        return connection.message(message.text)
    CONNECTIONS.delete(message.connection)
    connection.close()
}

/**
 * Boots the app over the modules the listener sent, or records why it could not.
 *
 * A throw anywhere in here leaves `app` undefined and the message in `failure`, which is what 38.4
 * asks for: the command keeps answering, and what it answers says what is wrong.
 */
async function open(
    start: Extract<ToWorker, { kind: 'start' }>,
): Promise<void> {
    app = undefined
    mux = undefined
    carried = undefined
    failure = start.failure
    // 44.79, 38.260 — the window's requests are told apart by the credential in its cookie.
    if (start.window !== '') void serveLocally(start.window)
    if (failure !== '') return
    const root = start.root
    const compilation = start.compilation
    try {
        // ONE PLUGIN, TWO CALLERS: the runtime resolves this worker's `import()` through it and
        // the bundler resolves the browser's graph through it, so the two lanes cannot disagree
        // about what a specifier means. Registering it is process-wide — which is a worker rather
        // than the command, so a reload is a new registry rather than a cache to bust.
        const serving = serveApp(root, compilation)

        // ASKED FOR TOGETHER. The bundle, the public directory and the server's own
        // tables depend on none of each other — `serveApp` registered the plugin as it was called,
        // before any of them asks it anything — and on a reload every one of them is latency the
        // author waits on, so the bundle is handed over still building (`SourceParts.client`).
        //
        // ONE LISTING of the public directories — the compile's — for the bundle's externals and for
        // what is served. 38.19 — OUT OF THE SOURCE TREE. `abide build` copies these into its output
        // and dev has no output, so the address answers where the author's file actually is.
        const published = publishedUnder(root, start.published)
        const bundling = bundleInMemory(root, compilation, start.published)
        const { origin, table } = await serving

        // THE SAME `App` a served build boots, so an app's hooks and middleware run in dev too — and its
        // sources are read INSIDE the boot, as a served build reads them: a document's head carries
        // what the resolved configuration says (28.4's app name), which is not resolved before it.
        app = await bootApp(origin, async () => {
            // 38.17 — THE RELOAD CLIENT IS THIS WORKER'S, not the bundle's, and it goes in whether or
            // not there is an entry beside it: a bundle that failed is exactly when a reader needs the
            // next save to reach them. `clientTags` writes nothing for a manifest with no entry.
            const sources = await appSources({
                table,
                handlers: table.handlers,
                published,
                client: bundling.then((bundle) => ({
                    manifest: bundle.manifest,
                    head: `<script type="module" src="${RELOAD_CLIENT_ADDRESS}"></script>`,
                    // 45.9 — a worker a served build registered on this origin is removed rather than
                    // left answering a dev server from what it saved.
                    offline: false,
                    framework: (pathname, request) =>
                        pathname === RELOAD_CLIENT_ADDRESS
                            ? new Response(RELOAD_CLIENT, {
                                  headers: {
                                      'content-type':
                                          'text/javascript; charset=utf-8',
                                      'cache-control': 'no-store',
                                  },
                              })
                            : pathname === DEV_LAUNCHER_ADDRESS
                              ? launchPreview(start, published, request)
                              : bundle.framework(pathname, request),
                })),
                explained: (thrown) => failedDocument(describe(thrown)),
            })
            carried = sources
            return sources
        })
        // 18.1 — the mux `App.listen` would open, over the app's own record: a frame's `rpc.raw` and
        // MCP surface are this app's.
        mux = app.openMux()
    } catch (thrown) {
        failure = messageOf(thrown)
    }
}

/**
 * 38.258 — what the window opens with: the name the app shows and what its `onLauncher` answers,
 * the defaults where it answers something 38.80 refuses, which is said.
 */
function nativeWindow(
    root: string,
): NonNullable<Extract<FromWorker, { kind: 'ready' }>['native']> {
    const answered = launcherOptions()
    if (typeof answered === 'string')
        console.error(`abide dev: ${answered}. RULEBOOK 38.80.`)
    return {
        name: shownName(),
        // 38.276 — this worker's folder is the ` Dev` app's; the installed app's is its own name's.
        // 38.300, 38.301 — production only where the builds answer alike, so its data is this build's.
        develop: developFolders(
            APP_PACKAGE.current.name,
            undefined,
            isSplit(root) ? undefined : publicUrl(),
        ),
        options:
            typeof answered === 'string'
                ? (launcherOf(undefined) as Launcher)
                : answered,
    }
}

/** 38.80 — what the app's `onLauncher` answers, or the refusal naming what is wrong with it. */
function launcherOptions(): Launcher | string {
    return launcherOf(inOrder(HOOKS.launcher).at(-1)?.())
}

/**
 * 38.261 — the launcher page, as the native app's launcher would show it with nothing remembered:
 * each form it offers leads back to the app, which `abide dev` has already started.
 */
function launchPreview(
    start: Extract<ToWorker, { kind: 'start' }>,
    published: Map<string, string>,
    request: Request,
): Response {
    const answering = (async () => {
        const made = build()
        const options = launcherOptions()
        const offers = typeof options === 'string' ? undefined : options
        const back = DEV_OPEN_ADDRESS
        const launchPage =
            start.launcher === undefined
                ? undefined
                : ((await import(start.launcher)) as LaunchModule)
        const focus = new URL(request.url).searchParams.get('focus')
        return launchAnswer(
            launchPage,
            launchDocument(
                isNativeBuild(made)
                    ? start.compilation.files[launcherFile(made)]
                    : undefined,
            ),
            {
                name: shownName(),
                start: offers?.start === false ? undefined : back,
                connect: offers?.connect === false ? undefined : back,
                fields: configFields({ ...derived(), ...process.env }),
                url: '',
                failure: undefined,
                focus:
                    focus === 'connect' && offers?.connect !== false
                        ? 'connect'
                        : undefined,
                // 38.101 — the icon at the address the app answers it at; the accent is drawn from
                // it by `abide build` alone, so the page shows the system's.
                icon: published.has(ICON_ADDRESSES.png.slice(1))
                    ? ICON_ADDRESSES.png
                    : undefined,
                accent: undefined,
            },
        )
    })()
    return new Response(
        new ReadableStream({
            async start(controller) {
                controller.enqueue(await (await answering).bytes())
                controller.close()
            },
        }),
        {
            headers: {
                'content-type': 'text/html; charset=utf-8',
                'cache-control': 'no-store',
            },
        },
    )
}

/**
 * The client bundle (`clientBundle`), built into memory, and what answers it.
 *
 * A FAILURE IS AN EMPTY BUNDLE AND NOT A THROW (38.17). The pages still render, the document still
 * loads the reload client, and the next save is what fixes it — the error goes to THE TERMINAL
 * RATHER THAN THE DOCUMENT, where the author started the command.
 */
async function bundleInMemory(
    root: string,
    compilation: Compilation,
    published: Map<string, string>,
): Promise<{ manifest: Manifest; framework: AppSources['framework'] }> {
    let bundle: ClientBundle
    try {
        bundle = await clientBundle(root, compilation, published, 'dev')
    } catch (thrown) {
        const logs = thrown instanceof AggregateError ? thrown.errors : []
        console.error(
            `${messageOf(thrown)}\n${logs.map((log) => String(log)).join('\n')}`,
        )
        bundle = { files: new Map(), manifest: NO_MANIFEST }
    }
    const files = new Map<string, ServedFile>()
    for (const [name, { bytes, type, kind }] of bundle.files) {
        let body: () => BodyInit = () => bytes
        // 38.97 — PLACED ON THE FIRST ASK: only a debugger reads a map, and placing every chunk's up
        // front was ~45 ms of each reload on the docs app, whether or not one was open.
        if (kind === 'sourcemap') {
            let placed: Promise<string> | undefined
            body = () =>
                new ReadableStream({
                    async start(controller) {
                        placed ??= withAbideSources(
                            new TextDecoder().decode(bytes),
                            compilation,
                            root,
                        )
                        controller.enqueue(
                            new TextEncoder().encode(await placed),
                        )
                        controller.close()
                    },
                })
        }
        files.set(name, { type, body, encoded: {} })
    }
    // NO CACHING AT ALL, which is where dev parts company with 21.5: the names are stable across
    // rebuilds, so a browser told to keep `entry.js` for a year keeps the app it had at boot.
    return {
        manifest: bundle.manifest,
        framework: bundleServer(files, 'no-store'),
    }
}

/**
 * What a reader gets while the project does not compile: the message, and the reload client.
 *
 * The reload client brings them the fix. A document rather than a bare 500 body — the browser is
 * where the author is looking, and an error only the terminal carries is one they read on the next
 * save.
 */
function failedDocument(why: string): Response {
    return new Response(
        `<!doctype html><html><head><meta charset="utf-8"><title>abide dev</title>
<script type="module" src="${RELOAD_CLIENT_ADDRESS}"></script></head>
<body>${failureMarkup(why)}</body></html>`,
        {
            status: 500,
            // 21.1, 21.3 — this answers where no app stands to stamp it.
            headers: {
                'content-type': 'text/html; charset=utf-8',
                'cache-control': UNCACHED,
                'x-content-type-options': 'nosniff',
            },
        },
    )
}

function failureMarkup(why: string): string {
    return `<main><h1>abide dev</h1><pre>${escapeText(why)}</pre></main>`
}

// 38.15's other end. The listener force-closes every live socket when it replaces this worker, so
// a CLOSE is the rebuild and the reconnect that follows is the new app — there is no message to
// send and nothing to version. A reader who never opened the socket is told nothing, which is the
// same as before the save.
const RELOAD_CLIENT = `// Written by \`abide dev\`.
const address = location.origin.replace(/^http/, 'ws') + '${DEV_ADDRESS}'
let rebuilt = false

function connect() {
    const socket = new WebSocket(address)
    socket.onopen = () => { if (rebuilt) location.reload() }
    // THE RETRY IS WHAT WAITS FOR THE NEW WORKER. The listener answers this address 503 until the
    // replacement has compiled, so a reload fired on the close alone would race the app it is
    // meant to show.
    socket.onclose = () => { rebuilt = true; setTimeout(connect, 120) }
}

connect()
`

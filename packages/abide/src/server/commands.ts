// 38.12 — THE COMMAND LINE, for both hosts that have one: `abide`, over an app on disk, and a
// compiled app's executable, over the app it holds (38.50). One list, so a command either has is a
// command both have — the executable answers the ones that need the source and the compiler with a
// refusal naming `abide`, rather than not knowing them.

import { resolve } from 'node:path' // bun exposes no path helpers of its own
import { parseArgs } from 'node:util' // bun exposes no argv parser of its own yet

import { MCP_ADDRESS, OPENAPI_ADDRESS } from '#shared/ADDRESSES.ts'
import { BUILDS, PLATFORM_FACTS } from '#shared/BUILDS.ts'
import { messageOf } from '#shared/messageOf.ts'
import { withoutTrailingSlash } from '#shared/withoutTrailingSlash.ts'

import { importConfigured } from './abideModules.ts'
import { processBuild, servedBuild, spawnedBuild } from './appBuild.ts'
import { developed, developFolders } from './appData.ts'
import { banner } from './banner.ts'
import { buildAnswering, buildRefusal } from './buildAnswering.ts'
import { tlsFiles } from './config.ts'
import { type App, type AppHandle, appRoot, enterApp } from './createApp.ts'
import { stopOnSignalOrFault } from './faultPolicy.ts'
import { logIn, LOGIN_BROWSER } from './heldSeals.ts'
import {
    type ExecutableRelease,
    installStaged,
    keepHostCurrent,
} from './hostUpdates.ts'
import { OWN_BRIDGE_APP } from './OWN_BRIDGE_APP.ts'
import {
    callHandler,
    type Send,
    sendHere,
    sendTo,
    watch as watchAddress,
} from './remote.ts'
import { RENAMED } from './RENAMED.ts'
import { inScope, LISTENING } from './requestScope.ts'
import { shell } from './shell.ts'

/** What a command is handed: the words after the flags, the command's own first, and the flags. */
export type Given = ReturnType<typeof parseFlags>

type Command = (given: Given) => Promise<number | undefined>

/** The commands that need the app's source and the compiler, which only `abide` holds. */
type SourceCommands = Record<
    | 'scaffold'
    | 'dev'
    | 'build'
    | 'check'
    | 'format'
    | 'routes'
    | 'lsp'
    | 'content-mapper',
    Command
>

/** Where the app a command means is — everything the two hosts differ in. */
export type Host = {
    /** What usage and every message speak as: `abide`, or the name the executable was run by. */
    name: string
    /** What `--version` prints: abide's own, or the compiled app's. 38.115. */
    version: string
    /**
     * The app the invocation means, found once off its flags (38.25): every command that serves,
     * boots, lists or announces it derives from this one handle.
     */
    app: (given: Given) => AppHandle
    /**
     * 38.277 — the running app a command reaches where `--url` names none: the native executable's,
     * as its window left it. `undefined` where the host remembers none, and the build is booted here.
     */
    reach: (() => Promise<string | undefined>) | undefined
    source: SourceCommands | undefined
    /** 38.365 — what a headless executable updates itself by; `undefined` for every other host. */
    release?: ExecutableRelease | undefined
}

/**
 * Runs the command `argv` names; returns its exit code, or `undefined` where it took over.
 *
 * A COMMAND RETURNING NO CODE HAS TAKEN THE PROCESS OVER, and the caller must not exit on it —
 * doing so would close the socket `start` just bound, in the same tick it bound it.
 */
export async function runCommands(
    host: Host,
    argv: string[],
): Promise<number | undefined> {
    const commands = commandsOf(host)
    // 38.2 — EVERYTHING AFTER THE FILE IS THE SCRIPT'S, flags included, so `run` is taken before the
    // parser sees an argument it does not know.
    const given =
        argv[0] === 'run'
            ? { positionals: argv, values: {} }
            : parsed(withBareUrl(argv))
    // 38.113 — a flag the parser refuses is one line and the usage, never the parser's stack.
    if (typeof given === 'string') {
        console.error(`${host.name}: ${given}\n\n${usage(host, commands)}`)
        return 1
    }
    const command = given.positionals[0]
    if (command === 'help' || given.values.help) {
        console.log(usage(host, commands))
        return 0
    }
    if (given.values.version) {
        console.log(host.version)
        return 0
    }
    // 38.48 — a flag renamed is named as what replaced it.
    for (const [flag, now] of Object.entries(RENAMED.flags))
        if (given.values[flag as keyof typeof given.values] !== undefined) {
            console.error(`${host.name}: --${flag} is ${now}.`)
            return 1
        }
    if (command === undefined)
        return await shellOn(host, host.app(given), given)
    // 38.273 — a command `abide build` replaced is named as what replaced it.
    let nearest: string | undefined =
        host.source === undefined ? undefined : RENAMED.commands[command]
    let nearestDistance =
        nearest === undefined ? NEAREST_COMMAND_DISTANCE + 1 : 0
    for (const [name, , body] of commands) {
        const word = name.split(' ')[0] as string
        if (word === command) return await body(given)
        const distance = editDistance(word, command)
        if (distance < nearestDistance) {
            nearest = word
            nearestDistance = distance
        }
    }
    // 38.114 — a near miss is named, and the usage is left for a word nothing is near.
    console.error(
        nearest === undefined
            ? `${host.name}: unknown command '${command}'\n\n${usage(host, commands)}`
            : `${host.name}: unknown command '${command}' — did you mean \`${host.name} ${nearest}\`?`,
    )
    return 1
}

// Two edits covers a dropped, doubled or swapped letter; three reaches unrelated words.
const NEAREST_COMMAND_DISTANCE = 2

/** The Levenshtein distance between two words: the fewest insertions, deletions and substitutions. */
function editDistance(from: string, to: string): number {
    let previous: number[] = []
    for (let column = 0; column <= to.length; column++) previous.push(column)
    for (let row = 1; row <= from.length; row++) {
        const current = [row]
        for (let column = 1; column <= to.length; column++)
            current.push(
                Math.min(
                    (previous[column] as number) + 1,
                    (current[column - 1] as number) + 1,
                    (previous[column - 1] as number) +
                        (from[row - 1] === to[column - 1] ? 0 : 1),
                ),
            )
        previous = current
    }
    return previous[to.length] as number
}

// A command, and whether it is one of `SourceCommands` — which a host without them still answers
// (38.51), and does not list (38.52).
type Row = [usage: string, meaning: string, run: Command, sourced: boolean]

function commandsOf(host: Host): Row[] {
    const fromSource = (
        usage: string,
        meaning: string,
        name: keyof SourceCommands,
    ): Row => [
        usage,
        meaning,
        (given) =>
            host.source === undefined
                ? needsSource(host, name)
                : host.source[name](given),
        true,
    ]
    return [
        fromSource(
            'scaffold <name> [--todo]',
            'write the least an app is, or with --todo a todo app',
            'scaffold',
        ),
        [
            'run <file> [args…]',
            'run a script under the abide runtime',
            (given) => run(host, host.app(given), given),
            false,
        ],
        fromSource(
            'dev [--macos] [--linux] [--windows] [--headless] [--web] [--visionos] [--ios]',
            'serve with the compiler in the loop, and each native build in its window',
            'dev',
        ),
        fromSource(
            'build [--macos] [--linux] [--windows] [--web] [--visionos] [--ios] [--headless] [--publish]',
            'every platform the app has, or the ones named, as an executable each — each native one in its native app',
            'build',
        ),
        // 38.273 — `start` is the executable's: an app on disk is served by `abide dev`, or by
        // `abide` with no command.
        ...(host.source === undefined
            ? [
                  [
                      'start',
                      'serve the app',
                      (given: Given) => start(host, host.app(given), given),
                      false,
                  ] satisfies Row,
              ]
            : []),
        [
            'call <address> [args]',
            'one call to one handler',
            (given) => call(host, host.app(given), given),
            false,
        ],
        [
            'openapi',
            'the OpenAPI document, written rather than served',
            (given) => openapi(host, host.app(given), given),
            false,
        ],
        [
            'mcp',
            "the app's MCP server over stdio",
            (given) => mcp(host, host.app(given), given),
            false,
        ],
        [
            'login',
            'log in to the app --url names, else ABIDE_URL, in the browser — calls to it carry the login',
            (given) => login(host, host.app(given), given),
            false,
        ],
        [
            'watch <address> [args]',
            "a live subscription to one of the app's followed GETs",
            (given) => watch(host, host.app(given), given),
            false,
        ],
        fromSource(
            'check [dir…]',
            'type-check the templates and the TypeScript, on the line you wrote',
            'check',
        ),
        fromSource(
            'format [--check] [path…]',
            'format every .abide — its code by bun fmt, its markup by its nesting',
            'format',
        ),
        fromSource(
            'routes [--json] [--macos] [--linux] [--windows] [--web]',
            'every address the app answers, its file, and where each hook is filed',
            'routes',
        ),
        fromSource('lsp', 'the .abide language server, over stdio', 'lsp'),
        fromSource(
            'content-mapper',
            "TypeScript's content mapper for .abide, .swift and .rs, over stdio — run by tsc --runExternalCode",
            'content-mapper',
        ),
        [
            'data clear | data pull [--from [<origin>]]',
            "empty the data folder abide dev runs the build with, or replace it with the installed app's, or a server's snapshot",
            (given) =>
                host.source === undefined
                    ? needsSource(host, 'data')
                    : data(host, host.app(given), given),
            true,
        ],
    ]
}

/** Refuses a command that needs the source, pointing at `abide`; returns the exit code. 38.51. */
async function needsSource(host: Host, name: string): Promise<number> {
    console.error(
        `${host.name} ${name}: needs the app's source and the compiler, which this executable does not hold. Run \`abide ${name}\` where the source is.`,
    )
    return 1
}

/**
 * The usage text, listing what the host can run.
 *
 * 38.52 — an executable lists neither the commands it only refuses nor the flags only they read.
 */
function usage(host: Host, commands: Row[]): string {
    const sourced = host.source !== undefined
    let width = 0
    for (const [command, , , needs] of commands)
        if (sourced || !needs) width = Math.max(width, command.length)
    let text = `${host.name} <command>\n${host.name} [--url [<origin>]]  a shell on the app — served here, or the running one --url names\n\n`
    for (const [command, meaning, , needs] of commands)
        if (sourced || !needs)
            text += `  ${command.padEnd(width)}  ${meaning}\n`
    if (!sourced)
        return `${text}
  --port      the listen port the app is served on
  --hostname  the interface it listens on — every one where none is named
  --url       the running app the shell, call, watch, openapi, mcp and login talk to — ABIDE_URL given none
  --method    the method call sends, where the handler answers more than one
  --version   the version of this executable's app
`
    text += `
  --root       the app's source directory, where its pages sit —
               src/ where you stand, or where you stand, whichever has one
  --out        where build writes its executables — dist/ beside the app by default
  --port       the listen port for dev and the shell's app
  --hostname   the interface they listen on — every one where none is named
  --url        the running app the shell, call, watch, openapi, mcp and login talk to — ABIDE_URL given none
  --target     the platforms build writes the executables for — linux-x64, darwin-arm64…,
               comma-separated for one executable each
  --required   marks the native app's update as one to install now
  --notes      a file whose text the native app's update carries, for the page to show
  --unsigned   writes a native app unsigned, for a signer of your own, and no update
  --publish    sends the update of each app that runs off the web build to the releases ABIDE_URL keeps
  --macos      the Mac build: build's .app, the shell's, and dev's in the native window
  --linux      the Linux build: build's native app, the shell's, and dev's in the native window
  --windows    the Windows build: build's native app, the shell's, and dev's in the native window
  --web        the web build: build's executable
  --visionos   the visionOS app: build's window on ABIDE_URL, and dev's in the Simulator
  --ios        the iOS app: build's window on ABIDE_URL, and dev's in the Simulator
  --headless   a native build with no window on it — build's executable, for any platform, dev's server
  --from       the server data pull takes a snapshot of — ABIDE_URL given none
  --method     the method call sends, where the handler answers more than one
  --version    the version of abide
`
    return text
}

/**
 * `argv` with a `--url` given no value — the last word, or one before another flag — written as
 * `--url=`, which the parser reads as the empty value 38.279 means `ABIDE_URL` by.
 */
function withBareUrl(argv: string[]): string[] {
    const written: string[] = []
    for (let index = 0; index < argv.length; index += 1) {
        const word = argv[index] as string
        const next = argv[index + 1]
        written.push(
            (word === '--url' || word === '--from') &&
                (next === undefined || next.startsWith('-'))
                ? `${word}=`
                : word,
        )
    }
    return written
}

/** The words and flags `argv` holds, or the parser's refusal of a flag, as one line. */
function parsed(argv: string[]) {
    try {
        return parseFlags(argv)
    } catch (thrown) {
        const { code, message } = thrown as {
            code?: string | undefined
            message: string
        }
        if (!code?.startsWith('ERR_PARSE_ARGS_')) throw thrown
        // Bun's message goes on to advise `--`, which no command here reads.
        const refusal = message.split('. ')[0] as string
        return `${refusal[0]?.toLowerCase()}${refusal.slice(1)}`
    }
}

function parseFlags(argv: string[]) {
    return parseArgs({
        args: argv,
        options: {
            // NO DEFAULT HERE EITHER. `cd ledger && abide dev` is what the docs tell an author to
            // type and `--root ./src` is what an app's own scripts write, so which directory is
            // meant is a question `appRoot` answers rather than one the parser assumes.
            root: { type: 'string' },
            out: { type: 'string' },
            // NO DEFAULT, which is not an omission: `Bun.serve` given no port already reads
            // `PORT` and then falls back to 3000 — `abide dev` scanning on from there, 38.63 — and
            // a default written here would take that away from every host that sets it.
            port: { type: 'string' },
            // NO DEFAULT EITHER: `Bun.serve` given none binds every interface (38.136).
            hostname: { type: 'string' },
            url: { type: 'string' },
            // 38.299 — `abide data pull --from`: the server whose snapshot replaces the data folder.
            from: { type: 'string' },
            method: { type: 'string' },
            target: { type: 'string' },
            // 38.146 — what the update `abide build` writes beside a native app says of itself.
            required: { type: 'boolean' },
            notes: { type: 'string' },
            // 38.243 — `abide build --macos --unsigned`: the .app for a signer of the author's own.
            unsigned: { type: 'boolean' },
            // 38.289 — `abide build --publish`: each native app's update sent to `ABIDE_URL`.
            publish: { type: 'boolean' },
            // 38.258, 38.267, 38.270 — `abide dev --macos`, the Mac app's window on the Mac build;
            // `abide build --macos`, its .app; and the same of the Linux and Windows builds.
            macos: { type: 'boolean' },
            linux: { type: 'boolean' },
            windows: { type: 'boolean' },
            // 38.316 — `abide build --visionos`, the visionOS app; `abide dev --visionos`, it in the
            // Simulator.
            visionos: { type: 'boolean' },
            // 38.316 — `abide build --ios`, the iOS app; `abide dev --ios`, it in the Simulator.
            ios: { type: 'boolean' },
            // 38.270 — `abide build --web`, the web executable.
            web: { type: 'boolean' },
            // 38.258, 38.271 — the Mac build with no window on it, served or written.
            headless: { type: 'boolean' },
            platforms: { type: 'string' },
            json: { type: 'boolean' },
            check: { type: 'boolean' },
            // 38.112 — `abide scaffold --todo`: the todo app.
            todo: { type: 'boolean' },
            help: { type: 'boolean', short: 'h' },
            version: { type: 'boolean', short: 'v' },
        },
        allowPositionals: true,
    })
}

/**
 * The running app a command talks to, with no trailing slash; `undefined` where it boots the build
 * here; or the exit code of a refusal.
 *
 * 38.277 — `--url`'s app, else the one `host.reach` remembers, else none. 38.279 — `--url` given no
 * value names `ABIDE_URL`. 38.278 — an app whose builds answer differently is never talked to by the
 * other build's command line.
 */
async function reached(
    host: Host,
    app: AppHandle,
    given: Given,
): Promise<string | undefined | number> {
    const named = given.values.url
    let url: string | undefined
    if (named === undefined)
        try {
            url = await host.reach?.()
        } catch (thrown) {
            console.error(`${spoken(host, given)}: ${messageOf(thrown)}`)
            return 1
        }
    else {
        url = await urlNamed(app, named)
        if (url === undefined) {
            console.error(
                `${spoken(host, given)}: --url given no value names ABIDE_URL, and none is set.`,
            )
            return 1
        }
    }
    if (url === undefined) return undefined
    url = withoutTrailingSlash(url)
    const refusal = app.split
        ? buildRefusal(url, await buildAnswering(url), app.build, true)
        : undefined
    if (refusal !== undefined) {
        console.error(`${spoken(host, given)}: ${refusal}`)
        return 1
    }
    return url
}

/** What a command's messages are said as: the host, and the command where one was given. */
function spoken(host: Host, given: Given): string {
    const command = given.positionals[0]
    return command === undefined ? host.name : `${host.name} ${command}`
}

/**
 * How a command sends to the app it reached — or to the build booted here, where it reached none
 * (38.277) — or the exit code of a refusal.
 */
async function sending(
    host: Host,
    app: AppHandle,
    given: Given,
): Promise<Send | number> {
    const url = await reached(host, app, given)
    if (typeof url === 'number') return url
    if (url !== undefined) return sendTo(url)
    const booted = await booting(host, app, given)
    if (typeof booted === 'number') return booted
    return sendHere(booted)
}

/**
 * The app served and listening, with the address it answers at and the banner it is announced by —
 * or the exit code of a refusal to. 38.6.
 *
 * Stopped on a signal or an unawaited fault ONCE SERVING, and not before: a boot that fails is
 * 37.6's to fail hard.
 */
async function served(
    host: Host,
    app: AppHandle,
    given: Given,
): Promise<{ app: App; url: string; heading: string } | number> {
    // 36.3 — `dev`, `build`, the shell and `start` each name the environment where the process was started with
    // none, and leave one it was started with exactly as given.
    process.env.NODE_ENV ??= 'production'
    const booted = await booting(host, app, given)
    if (typeof booted === 'number') return booted
    const { port, hostname } = given.values
    await booted.listen({
        port: port === undefined ? undefined : Number(port),
        hostname,
        // 38.341 — https where `ABIDE_TLS_CERT` and `ABIDE_TLS_KEY` name the files.
        tls: tlsFiles(),
    })
    stopOnSignalOrFault(booted, installStaged)
    const server = LISTENING.server as Bun.Server<unknown>
    // 38.326 — announced as it was run: `start` or no command, and the build a flag named.
    const words =
        given.positionals[0] === undefined ? [] : [given.positionals[0]]
    for (const build of BUILDS)
        if ((given.values as Record<string, unknown>)[build] === true)
            words.push(`--${build}`)
    return {
        app: booted,
        url: withoutTrailingSlash(server.url.href),
        heading: banner(
            host.name,
            words.join(' '),
            app.package,
            server,
            hostname,
        ),
    }
}

/** The app booted in this process, or the exit code of a refusal naming why there is none. */
async function booting(
    host: Host,
    app: AppHandle,
    given: Given,
): Promise<App | number> {
    const booted = await app.boot()
    if (typeof booted === 'string') {
        console.error(`${spoken(host, given)}: ${booted}`)
        return 1
    }
    return booted
}

/**
 * `start`: serves the app.
 *
 * 38.67 — READS NO INPUT, and hands back no code for the process to exit on: the process is the
 * server, for a container or a supervisor to stop.
 */
async function start(
    host: Host,
    app: AppHandle,
    given: Given,
): Promise<number | undefined> {
    const serving = await served(host, app, given)
    if (typeof serving === 'number') return serving
    console.log(serving.heading)
    // 38.365 — alone among the commands that serve: a shell is somebody's terminal.
    keepHostCurrent(serving.app, host.release)
    return undefined
}

/**
 * The command line with no command: 38.7's shell, on the running app 38.277 reaches or on the app
 * served here.
 *
 * 38.7 — REACHING ONE, BOOTS NOTHING. 38.53 — without, the app served and the shell on it, over http
 * as a remote one's is. 38.54 — `exit` stops the app. 38.55 — input that ends leaves it serving, and
 * hands back no code for the process to exit on.
 */
async function shellOn(
    host: Host,
    app: AppHandle,
    given: Given,
): Promise<number | undefined> {
    const url = await reached(host, app, given)
    if (typeof url === 'number') return url
    if (url !== undefined) {
        await shell({
            send: sendTo(url),
            handlers: await app.handlers(),
            heading: `${host.name}: ${url}`,
            local: false,
        })
        return 0
    }
    const serving = await served(host, app, given)
    if (typeof serving === 'number') return serving
    // After the serve, which built the app where nothing had.
    const ended = await shell({
        send: sendTo(serving.url),
        handlers: await app.handlers(),
        heading: serving.heading,
        local: true,
    })
    if (ended === 'ended') return undefined
    await serving.app.stop()
    return 0
}

/**
 * `run`: runs a script under the abide runtime.
 *
 * 38.2 — the request scope installed, the configuration resolved against the app it stands in,
 * and the script run in a scope of its own — so it imports through `#src/*` and reads
 * `config` without a build.
 *
 * HANDS BACK NO CODE ONCE THE SCRIPT IS RUNNING, as `start` does: the script's top level settling
 * is not the script ending. A timer, a server or a socket it left open keeps the process alive,
 * and a `process.exitCode` it set is what the process exits with.
 */
async function run(
    host: Host,
    app: AppHandle,
    { positionals: [, file, ...rest] }: Given,
): Promise<number | undefined> {
    if (file === undefined) {
        console.error(
            `${host.name} run: name the file — ${host.name} run <file> [args…]`,
        )
        return 1
    }
    const path = resolve(file)
    process.argv = [process.argv[0] as string, path, ...rest]
    // 38.205 — A SCRIPT IMPORTS A `.abide` AS A TEST DOES: the compilation of the app's sources as
    // they stand, served before the script loads — the build `bun test`'s preload serves (38.109),
    // shared with it by the sources' hash. An executable carries no sources, and finds no root.
    const root = appRoot(undefined)
    const served =
        root === undefined
            ? undefined
            : await servedBuild(
                  root,
                  await processBuild(root, true),
                  spawnedBuild,
              )
    // 38.57 — entered as `bootApp` enters it, its server blocks aside save those filing `onConfig`:
    // a script reads the configuration the app runs with, and boots nothing.
    await enterApp({
        hooks: served && (() => importConfigured(served.table)),
        package: app.package,
        build: app.build,
    })
    await inScope(undefined, () => import(Bun.pathToFileURL(path).href))
    return undefined
}

/** `watch <address> [args]`: a `GET`'s value and each patch, as its event stream sends them (38.69). */
async function watch(
    host: Host,
    app: AppHandle,
    given: Given,
): Promise<number> {
    const {
        positionals: [, address, ...args],
    } = given
    if (address === undefined) {
        console.error(
            `${host.name} watch: name the GET — ${host.name} watch chat/room room=lobby`,
        )
        return 1
    }
    const send = await sending(host, app, given)
    if (typeof send === 'number') return send
    return watchAddress(send, address, args).catch((thrown: Error) => {
        console.error(`${host.name} watch: ${thrown.message}`)
        return 1
    })
}

/**
 * 38.296, 38.299 — `data clear` empties the data folder `abide dev` runs the build with, and `data
 * pull` replaces it with the installed app's, or with the snapshot the server `--from` names answers
 * (38.297) — the folder replaced kept as its backup either way. Returns the exit code.
 */
async function data(host: Host, app: AppHandle, given: Given): Promise<number> {
    const said = `${host.name} data`
    const action = given.positionals[1]
    if (action !== 'clear' && action !== 'pull') {
        console.error(`${said}: say clear or pull — ${said} pull --from`)
        return 1
    }
    const from = given.values.from
    // the platform with a window has an installed app to pull from (38.299)
    const installed = PLATFORM_FACTS[app.build].window
    if (action === 'pull' && from === undefined && !installed) {
        console.error(
            `${said} pull: only a native build has an installed app to pull from — name a server with --from. RULEBOOK 38.299.`,
        )
        return 1
    }
    const target = from === undefined ? undefined : await urlNamed(app, from)
    if (from !== undefined && target === undefined) {
        console.error(
            `${said} pull: --from given no value names ABIDE_URL, and none is set.`,
        )
        return 1
    }
    // 38.296 — what the Develop menu does, read as the app configures its folders (`publicUrl`
    // enters it), the build's under its dev name.
    await app.publicUrl()
    const folders = developFolders(app.package.name, app.build, target)
    try {
        console.log(
            `${said}: ${await developed(
                action === 'clear'
                    ? 'clearData'
                    : target === undefined
                      ? 'pullInstalled'
                      : 'pullProduction',
                folders,
                () => {},
                app.build,
                app.split,
            )}`,
        )
    } catch (thrown) {
        console.error(`${said}: ${messageOf(thrown)}`)
        return 1
    }
    return 0
}

/**
 * The app a `--url` or `--from` names, with no trailing slash: its value, or `ABIDE_URL` as the app
 * configures it where given none (38.279) — `undefined` where that is unset.
 */
async function urlNamed(
    app: AppHandle,
    value: string,
): Promise<string | undefined> {
    const url = value === '' ? await app.publicUrl() : value
    return url === undefined || url === ''
        ? undefined
        : withoutTrailingSlash(url)
}

/**
 * 38.288 — logs in to the app `--url` names, or else `ABIDE_URL`, by a device login approved in a
 * browser, and keeps the seal it answers (38.287); returns the exit code.
 */
async function login(
    host: Host,
    app: AppHandle,
    given: Given,
): Promise<number> {
    const url = await urlNamed(app, given.values.url ?? '')
    if (url === undefined) {
        console.error(
            `${host.name} login: name the app with --url, or set ABIDE_URL.`,
        )
        return 1
    }
    try {
        await logIn(url, (started) => {
            // 38.288 — PRINTED AS WELL AS OPENED: over ssh the browser is on another machine.
            console.log(`${host.name} login: open ${started.verificationUri}`)
            console.log(
                `${host.name} login: confirm the code ${started.userCode}`,
            )
            return LOGIN_BROWSER.open(started)
        })
    } catch (thrown) {
        console.error(`${host.name} login: ${messageOf(thrown)}`)
        return 1
    }
    console.log(`${host.name} login: logged in to ${url}`)
    return 0
}

/** `call`: one call to one handler on a running app. 38.8. */
async function call(host: Host, app: AppHandle, given: Given): Promise<number> {
    const {
        positionals: [, address, ...args],
        values: { method },
    } = given
    if (address === undefined) {
        console.error(
            `${host.name} call: name the handler — ${host.name} call invoices/getInvoice id=4310`,
        )
        return 1
    }
    const send = await sending(host, app, given)
    if (typeof send === 'number') return send
    // After `sending`, whose boot built the app where nothing had.
    const answered = await callHandler(
        send,
        address,
        args,
        method,
        await app.handlers(),
    ).catch((thrown: Error) => ({ code: 1, text: thrown.message }))
    if (answered.text !== '')
        (answered.code === 0 ? console.log : console.error)(answered.text)
    return answered.code
}

/**
 * `openapi`: prints the OpenAPI document — redirected to a file, where one is wanted.
 *
 * 38.9 — from the route table of the build reached (38.277); an app booted in this process derives
 * it from the same route table the served one does.
 */
async function openapi(
    host: Host,
    app: AppHandle,
    given: Given,
): Promise<number> {
    const send = await sending(host, app, given)
    if (typeof send === 'number') return send
    const answer = await send(OPENAPI_ADDRESS, {})
    if (!answer.ok) {
        console.error(
            `${host.name} openapi: the app answered ${answer.status}. The document lists every handler with openapi in its publish; none is.`,
        )
        return 1
    }
    console.log(JSON.stringify(await answer.json(), null, 4))
    return 0
}

/**
 * `mcp`: the app's MCP server over stdio.
 *
 * 38.9, 38.13 — a bridge a model client spawns and kills: each line in is a JSON-RPC message for
 * `/__abide/mcp`, and each answer is a line out.
 */
async function mcp(host: Host, app: AppHandle, given: Given): Promise<number> {
    // 44.126 — under the app's own bridge, which already gives the turn this app's tools.
    if (
        app.package.name !== undefined &&
        process.env[OWN_BRIDGE_APP] === app.package.name
    ) {
        console.error(
            `${host.name} mcp: run by ${app.package.name}'s own bridge, which gives its turns this app's tools already. RULEBOOK 44.126.`,
        )
        return 0
    }
    const send = await sending(host, app, given)
    if (typeof send === 'number') return send
    for await (const line of console) {
        if (line.trim() === '') continue
        const answer = await send(MCP_ADDRESS, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: line,
        })
        const text = await answer.text()
        if (text !== '') process.stdout.write(`${text}\n`)
    }
    return 0
}

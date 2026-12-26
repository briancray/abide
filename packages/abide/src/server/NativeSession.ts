// 38.71-38.75 — WHAT THE NATIVE WINDOW SHOWS, apart from the window: the app booted here, one
// connected to elsewhere, or neither — and what the launcher did last, kept across launches.

import type { NativeBuild } from '#shared/BUILDS.ts'
import { isFailed } from '#shared/Failed.ts'
import { messageOf } from '#shared/messageOf.ts'
import { randomToken } from '#shared/randomToken.ts'
import { withoutTrailingSlash } from '#shared/withoutTrailingSlash.ts'

import { buildAnswering, buildRefusal } from './buildAnswering.ts'
import { configuredMount, publicUrl, tlsFiles } from './config.ts'
import { type App, listenGuarded } from './createApp.ts'
import { reportUnexpected } from './hooks.ts'
import { isRunning } from './isRunning.ts'
import type { Launcher } from './launcherOptions.ts'
import type { Launch } from './launcherPage.ts'
import { LOOPBACK } from './LOOPBACK.ts'
import { openedAddress } from './menuBar.ts'
import { networkGuard } from './networkGuard.ts'
import { ranAnyway } from './ran.ts'
import { LISTENING } from './requestScope.ts'
import { writeWhole } from './writeWhole.ts'

/** What the launcher did last, and what its forms held, kept across launches. 38.73. */
type Remembered = {
    last: { start: Record<string, string> } | { connect: string } | null
    /** The start form's values the person changed from what it offered — 38.73 keeps no other. */
    values: Record<string, string>
    url: string
    port: number
    /** 38.340 — the port the network listener served at the last launch. */
    networkPort: number
    /** 38.156 — the page's background as sRGB bytes, `null` before a page has reported one. */
    background: [number, number, number] | null
    /** 38.175 — what seals the principal cookie where the app declares no secret, minted once. */
    principalSecret: string
    /** 38.360 — the seal the window is signed in with, `null` where it is signed in with none. */
    windowSeal: string | null
}

type Failure = NonNullable<Launch['failure']>

const CONNECT_TIMEOUT_MILLISECONDS = 5000

// 38.360 — `native.json` holds a seal and the secret that signs it: its user's alone to read.
const OWNER_ONLY = 0o600

/**
 * The launcher's state machine: start an app here, connect to one elsewhere, disconnect, and
 * remember which in `native.json` under `directory`.
 *
 * `boot` boots the app a start serves — `bootEntered` in the executable, anything an `App` in a test.
 */
export class NativeSession {
    private readonly stateFile: string
    /** 38.280 — where the address of the server this session serves is kept while it serves. */
    private readonly serverFile: string
    private readonly boot: () => Promise<App>
    /** 38.278 — the one build a connect may reach, where the app's builds answer differently. */
    private readonly only: NativeBuild | undefined
    /** 38.340 — whether a start opens a network listener too, and on what terms. */
    private readonly network: boolean | 'http'
    /** 38.340 — the port `onLauncher` names for that listener, 0 where it names none. */
    private readonly networkPort: number
    readonly remembered: Remembered
    /** What the window shows: the app served here, one elsewhere, or neither. */
    private current: { url: string; app: App | undefined } | undefined
    /** The last start or connect that was refused, until the page shows it. */
    private failure: Failure | undefined
    /** 38.355 — the URL the native app was opened with last, until there is an app to show it in. */
    private held: string | undefined
    /** Whether the window has been sent to the app `current` names. */
    private landed: boolean
    /** The last write of `native.json`, which the next waits for. */
    private written: Promise<void>

    private constructor(
        directory: string,
        boot: () => Promise<App>,
        only: NativeBuild | undefined,
        network: boolean | 'http',
        networkPort: number,
        remembered: Remembered,
    ) {
        this.stateFile = stateFileOf(directory)
        this.serverFile = serverFileOf(directory)
        this.boot = boot
        this.only = only
        this.network = network
        this.networkPort = networkPort
        this.remembered = remembered
        this.current = undefined
        this.failure = undefined
        this.held = undefined
        this.landed = false
        this.written = Promise.resolve()
    }

    /**
     * The session `directory`'s `native.json` remembers, or a fresh one where there is none. `only`
     * is this app's own build where its builds answer differently (38.278), and `network` and
     * `networkPort` what `onLauncher` answered for it (38.340).
     */
    static async open(
        directory: string,
        boot: () => Promise<App>,
        only: NativeBuild | undefined = undefined,
        network: boolean | 'http' = false,
        networkPort = 0,
    ): Promise<NativeSession> {
        const remembered: Remembered = {
            last: null,
            values: {},
            url: '',
            port: 0,
            networkPort: 0,
            background: null,
            principalSecret: randomToken(32, 'hex'),
            windowSeal: null,
            ...(await rememberedIn(directory)),
        }
        return new NativeSession(
            directory,
            boot,
            only,
            network,
            networkPort,
            remembered,
        )
    }

    /** The address the window shows, `undefined` where it shows the launcher. */
    get shown(): string | undefined {
        return this.current?.url
    }

    /**
     * 38.355 — where the window goes for `given`, a URL the native app was opened with, or
     * `undefined` where it is held for `land`: until the window has been sent to the app, a
     * navigation would race the load that hands it its credential (44.79).
     */
    opened(given: string): string | undefined {
        if (this.landed && this.current !== undefined)
            return openedAddress(given, this.current.url)
        this.held = given
        return undefined
    }

    /** Where the window goes as it is sent to the app, `undefined` where there is none to show. */
    land(): string | undefined {
        if (this.current === undefined) return undefined
        const held = this.held
        this.held = undefined
        this.landed = true
        return held === undefined
            ? this.current.url
            : openedAddress(held, this.current.url)
    }

    /** 38.285 — what the connect form offers: the URL connected to last, else the app's public URL. */
    get connectOffered(): string {
        return this.remembered.url || (publicUrl() ?? '')
    }

    /** The refusal the page has yet to show, handed over once. */
    takeFailure(): Failure | undefined {
        const shown = this.failure
        this.failure = undefined
        return shown
    }

    // 38.72 — the form's values are the environment the app is booted under, so 27.8 coerces them
    // and 27.7's schema refuses them as it would any other. 38.73 — THE NEXT LAUNCH KEEPS ONLY WHAT
    // DIFFERS FROM `offered`, what the form held before anyone typed: the rest follow what the app
    // offers then, so a default a release changed reaches a copy started before it.
    async start(
        values: Record<string, string>,
        offered: Record<string, string> = {},
    ): Promise<Failure | undefined> {
        await this.disconnect()
        const kept: Record<string, string> = {}
        for (const [name, value] of Object.entries(values))
            if (value !== offered[name]) kept[name] = value
        this.remembered.values = kept
        for (const [name, value] of Object.entries(values))
            if (value === '') delete process.env[name]
            else process.env[name] = value
        let app: App
        try {
            app = await this.boot()
        } catch (thrown) {
            return this.refuse(refused(thrown))
        }
        // 38.75 — THE PORT THE LAST LAUNCH SERVED ON, so the app's origin — and its storage with it —
        // is the one it had, and refused naming its holder where another has it, rather than moved:
        // a move would leave the app's storage behind at the old origin.
        const port = this.remembered.port
        try {
            await app.listen({ hostname: LOOPBACK, port })
        } catch (thrown) {
            return this.refuse(await stoppedOver(app, thrown, port))
        }
        const server = LISTENING.server as Bun.Server<unknown>
        this.remembered.port = server.port ?? 0
        // 38.340 — THE NETWORK LISTENER, beside the window's on a port of its own: on every interface,
        // behind its guard (38.342-38.344, 44.127), serving https where 38.341's files are set — on the
        // port `onLauncher` names, else the one it served last, so the address a visitor was handed
        // still reaches it.
        if (this.network !== false) {
            const networkPort = this.networkPort || this.remembered.networkPort
            try {
                this.remembered.networkPort =
                    (await listenGuarded(
                        app,
                        { port: networkPort, tls: tlsFiles() },
                        networkGuard(this.network),
                    )) ?? 0
            } catch (thrown) {
                return this.refuse(await stoppedOver(app, thrown, networkPort))
            }
        }
        this.remembered.last = { start: kept }
        this.current = {
            url: `${server.url.origin}${configuredMount()}/`,
            app,
        }
        await Promise.all([
            this.remember(),
            // 38.280 — what a command of the native executable reaches.
            Bun.write(
                this.serverFile,
                JSON.stringify({
                    url: this.current.url,
                    pid: process.pid,
                } satisfies Served),
            ),
        ])
        return undefined
    }

    async connect(given: string): Promise<Failure | undefined> {
        const text = given.trim()
        this.remembered.url = text
        const url = URL.parse(
            /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`,
        )
        if (
            url === null ||
            (url.protocol !== 'http:' && url.protocol !== 'https:')
        )
            return this.refuse({
                form: 'connect',
                message: `${text} is not an address.`,
                issues: {},
            })
        try {
            await fetch(url, {
                method: 'HEAD',
                redirect: 'manual',
                signal: AbortSignal.timeout(CONNECT_TIMEOUT_MILLISECONDS),
            })
        } catch {
            return this.refuse({
                form: 'connect',
                message: `Nothing answered at ${url.origin}.`,
                issues: {},
            })
        }
        // 38.278 — the window shows its own build's pages, which a split app's others lack.
        if (this.only !== undefined) {
            const reached = withoutTrailingSlash(`${url.origin}${url.pathname}`)
            const refusal = buildRefusal(
                reached,
                await buildAnswering(reached),
                this.only,
                true,
            )
            if (refusal !== undefined)
                return this.refuse({
                    form: 'connect',
                    message: refusal,
                    issues: {},
                })
        }
        await this.disconnect()
        this.remembered.last = { connect: url.href }
        this.current = { url: url.href, app: undefined }
        await this.remember()
        return undefined
    }

    /** Stops the app served here, if one is, and shows neither. */
    async disconnect(): Promise<void> {
        const leaving = this.current
        this.current = undefined
        this.landed = false
        if (leaving?.app === undefined) return
        // 38.280 — forgotten before the stop, so no command reaches a server that is going.
        await Bun.file(this.serverFile)
            .delete()
            .catch(() => undefined)
        await leaving.app.stop().catch(reportUnexpected)
    }

    /** 38.74 — disconnects, and forgets what was done last so the next launch does not redo it. */
    async forget(): Promise<void> {
        this.remembered.last = null
        await Promise.all([this.remember(), this.disconnect()])
    }

    /**
     * 38.73 — WHAT IT DID LAST, done again, where the launcher still offers it. `offered` is what the
     * start form offers at this launch, so a remembered value the app now offers is forgotten as a
     * start's own would be. 38.182 — a launcher whose one form asks for nothing starts at once, and
     * 38.187 — so does one told to.
     */
    async resume(
        options: Launcher,
        offered: Record<string, string>,
    ): Promise<void> {
        const last = this.remembered.last
        if (options.start && last !== null && 'start' in last)
            await this.start(last.start, offered)
        else if (options.connect && last !== null && 'connect' in last)
            await this.connect(last.connect)
        else if (
            options.start === 'immediately' ||
            (options.start &&
                !options.connect &&
                Object.keys(offered).length === 0)
        )
            await this.start({}, offered)
    }

    /** 38.156 — the background the window opens on at the next launch. */
    async rememberBackground(
        background: [number, number, number],
    ): Promise<void> {
        const last = this.remembered.background
        if (
            last !== null &&
            last[0] === background[0] &&
            last[1] === background[1] &&
            last[2] === background[2]
        )
            return
        this.remembered.background = background
        await this.remember()
    }

    /** 38.360 — the seal the window is signed in with now, for a command of the executable to send. */
    async rememberSeal(seal: string | undefined): Promise<void> {
        this.remembered.windowSeal = seal ?? null
        await this.remember()
    }

    private refuse(failure: Failure): Failure {
        this.failure = failure
        return failure
    }

    // ONE WRITE AT A TIME, each of what is remembered as it starts, so a sign-out written right after
    // a sign-in is what stays; and whole, since a command reads the file at each request (38.361).
    private remember(): Promise<void> {
        const write = (): Promise<void> =>
            writeWhole(
                this.stateFile,
                JSON.stringify(this.remembered, null, 4),
                OWNER_ONLY,
            )
        this.written = this.written.then(write, write)
        return this.written
    }
}

/**
 * The URL a launcher connected to last, as `directory`'s `native.json` remembers it, or `undefined`
 * where its last was a start or nothing. 38.277.
 */
export async function rememberedConnect(
    directory: string,
): Promise<string | undefined> {
    const last = (await rememberedIn(directory)).last
    return last !== null && last !== undefined && 'connect' in last
        ? last.connect
        : undefined
}

/** The seal the native app's window is signed in with, as `directory` keeps it. 38.360. */
export async function rememberedSeal(
    directory: string,
): Promise<string | undefined> {
    return (await rememberedIn(directory)).windowSeal ?? undefined
}

/** What 38.280 keeps of the server the native app serves: its address, and the process serving it. */
type Served = { url: string; pid: number }

// 38.73 — what the launcher remembers under `directory`.
function stateFileOf(directory: string): string {
    return `${directory}/native.json`
}

/** What `directory`'s `native.json` remembers, or nothing where it holds none. 38.73. */
async function rememberedIn(directory: string): Promise<Partial<Remembered>> {
    return (await Bun.file(stateFileOf(directory))
        .json()
        .catch(() => ({}))) as Partial<Remembered>
}

// 38.280 — beside `native.json`.
function serverFileOf(directory: string): string {
    return `${directory}/server.json`
}

/**
 * The address of the server the native app serves, as 38.280 keeps it under `directory`, or
 * `undefined` where it serves none — or where the process that wrote it has ended without forgetting.
 */
export async function servedNow(
    directory: string,
): Promise<string | undefined> {
    const served = (await Bun.file(serverFileOf(directory))
        .json()
        .catch(() => undefined)) as Served | undefined
    return served === undefined || !isRunning(served.pid)
        ? undefined
        : served.url
}

/**
 * The server the native app serves, launching the app with `launch` where it serves none and waiting
 * up to `timeout` for it to start one. 38.281. Throws where it starts none in that time.
 */
export async function launchedServer(
    directory: string,
    launch: () => void,
    timeout: number,
): Promise<string> {
    const now = await servedNow(directory)
    if (now !== undefined) return now
    launch()
    const until = Date.now() + timeout
    while (Date.now() < until) {
        await Bun.sleep(LAUNCH_POLL_MILLISECONDS)
        const served = await servedNow(directory)
        if (served !== undefined) return served
    }
    throw new Error(
        `the app was opened and started nothing within ${timeout / 1000} seconds — start it from its window, then run this again. RULEBOOK 38.281.`,
    )
}

const LAUNCH_POLL_MILLISECONDS = 100

/** What holds `port` on loopback, as `lsof` names it: its command and pid, or a process where it cannot say. */
async function holderOf(port: number): Promise<string> {
    try {
        const { written: text } = await ranAnyway([
            'lsof',
            '-nP',
            `-iTCP:${port}`,
            '-sTCP:LISTEN',
            '-Fpc',
        ])
        let pid = ''
        let command = ''
        for (const line of text.split('\n')) {
            if (line.startsWith('p') && pid === '') pid = line.slice(1)
            else if (line.startsWith('c') && command === '')
                command = line.slice(1)
        }
        if (pid !== '') return `${command || 'a process'} (pid ${pid})`
    } catch {}
    return 'another process'
}

/**
 * 38.75, 38.340 — the app a listener would not bind stopped, and the start's refusal: the holder of
 * the remembered `port` where another process has it, else the error.
 */
async function stoppedOver(
    app: App,
    thrown: unknown,
    port: number,
): Promise<Failure> {
    await app.stop().catch(reportUnexpected)
    if (port !== 0 && (thrown as { code?: unknown }).code === 'EADDRINUSE')
        return {
            form: 'start',
            message: `Port ${port}, which this app serves on, is held by ${await holderOf(port)}. Quit it, then start again.`,
            issues: {},
        }
    return refused(thrown)
}

/** A start's refusal: 27.7's issues by field, or the error's message. */
function refused(thrown: unknown): Failure {
    if (
        isFailed(thrown) &&
        thrown.data !== null &&
        typeof thrown.data === 'object'
    )
        return {
            form: 'start',
            message: 'The configuration was refused.',
            issues: Array.isArray(thrown.data)
                ? { '': thrown.data as string[] }
                : (thrown.data as Record<string, string[]>),
        }
    return {
        form: 'start',
        message: messageOf(thrown),
        issues: {},
    }
}

// 38.71-38.75 — WHAT THE NATIVE WINDOW SHOWS, apart from the window: the app booted here, one
// connected to elsewhere, or neither — and what the launcher did last, kept across launches.

import { isFailed } from '#shared/Failed.ts'
import { messageOf } from '#shared/messageOf.ts'
import { randomToken } from '#shared/randomToken.ts'

import { buildAnswering, otherBuild } from './buildAnswering.ts'
import { configuredMount } from './config.ts'
import type { App } from './createApp.ts'
import { reportUnexpected } from './hooks.ts'
import type { Launcher } from './launcherOptions.ts'
import type { Launch } from './launcherPage.ts'
import { LOOPBACK } from './LOOPBACK.ts'
import { LISTENING } from './requestScope.ts'

/** What the launcher did last, and what its forms held, kept across launches. 38.73. */
type Remembered = {
    last: { start: Record<string, string> } | { connect: string } | null
    /** The start form's values the person changed from what it offered — 38.73 keeps no other. */
    values: Record<string, string>
    url: string
    port: number
    /** 38.156 — the page's background as sRGB bytes, `null` before a page has reported one. */
    background: [number, number, number] | null
    /** 38.175 — what seals the principal cookie where the app declares no secret, minted once. */
    principalSecret: string
}

type Failure = NonNullable<Launch['failure']>

const CONNECT_TIMEOUT_MILLISECONDS = 5000

/**
 * The launcher's state machine: start an app here, connect to one elsewhere, disconnect, and
 * remember which in `native.json` under `directory`.
 *
 * `boot` boots the app a start serves — `bootEntered` in the executable, anything an `App` in a test.
 */
export class NativeSession {
    private readonly stateFile: string
    private readonly boot: () => Promise<App>
    /** 38.281 — whether the app's two builds answer differently, so a connect to the web one is refused. */
    private readonly split: boolean
    readonly remembered: Remembered
    /** What the window shows: the app served here, one elsewhere, or neither. */
    private current: { url: string; app: App | undefined } | undefined
    /** The last start or connect that was refused, until the page shows it. */
    private failure: Failure | undefined

    private constructor(
        directory: string,
        boot: () => Promise<App>,
        split: boolean,
        remembered: Remembered,
    ) {
        this.stateFile = `${directory}/native.json`
        this.boot = boot
        this.split = split
        this.remembered = remembered
        this.current = undefined
        this.failure = undefined
    }

    /**
     * The session `directory`'s `native.json` remembers, or a fresh one where there is none. `split`
     * is whether the app's two builds answer differently (38.281).
     */
    static async open(
        directory: string,
        boot: () => Promise<App>,
        split = false,
    ): Promise<NativeSession> {
        const remembered: Remembered = {
            last: null,
            values: {},
            url: '',
            port: 0,
            background: null,
            principalSecret: randomToken(32, 'hex'),
            ...(await Bun.file(`${directory}/native.json`)
                .json()
                .catch(() => ({}))),
        }
        return new NativeSession(directory, boot, split, remembered)
    }

    /** The address the window shows, `undefined` where it shows the launcher. */
    get shown(): string | undefined {
        return this.current?.url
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
        try {
            await app
                // 38.75.
                .listen({ hostname: LOOPBACK, port: this.remembered.port })
                // The port the last launch served on, so the app's origin — and its storage with
                // it — is the one it had; any free one where that is taken.
                .catch(() => app.listen({ hostname: LOOPBACK, port: 0 }))
        } catch (thrown) {
            await app.stop().catch(reportUnexpected)
            return this.refuse(refused(thrown))
        }
        const server = LISTENING.server as Bun.Server<unknown>
        this.remembered.port = server.port ?? 0
        this.remembered.last = { start: kept }
        this.current = {
            url: `${server.url.origin}${configuredMount()}/`,
            app,
        }
        await this.remember()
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
        // 38.281 — the window shows the native build's pages, which a split app's web build lacks.
        if (this.split) {
            const reached = withoutSlash(url)
            const theirs = await buildAnswering(reached)
            if (theirs !== undefined && theirs !== 'native')
                return this.refuse({
                    form: 'connect',
                    message: otherBuild(reached, theirs, 'native'),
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
        if (leaving?.app !== undefined)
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

    private refuse(failure: Failure): Failure {
        this.failure = failure
        return failure
    }

    private async remember(): Promise<void> {
        // `Bun.write` makes the directory the file is in.
        await Bun.write(
            this.stateFile,
            JSON.stringify(this.remembered, null, 4),
        )
    }
}

/**
 * The URL a launcher connected to last, as `directory`'s `native.json` remembers it, or `undefined`
 * where its last was a start or nothing. 38.280.
 */
export async function rememberedConnect(
    directory: string,
): Promise<string | undefined> {
    const remembered = (await Bun.file(`${directory}/native.json`)
        .json()
        .catch(() => ({}))) as Partial<Remembered>
    const last = remembered.last
    return last !== null && last !== undefined && 'connect' in last
        ? last.connect
        : undefined
}

// `url` with no query, no fragment and no trailing slash: what an address below the app is put after.
function withoutSlash(url: URL): string {
    return `${url.origin}${url.pathname.replace(/\/$/, '')}`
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

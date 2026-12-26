// 38.142-38.145 — A NATIVE APP KEEPING ITSELF CURRENT: the feed `onLauncher`'s `update` names is
// read, a newer app it signs is unpacked beside this one, and the two change places as the app
// quits — after `App.stop` (38.76), so nothing is running out of the app being replaced.
//
// STAGED BESIDE THE APP, on the same volume, so the swap is renames rather than a copy a crash could
// leave half done. THE MAC'S `.app` AND AN EXECUTABLE CHANGE PLACES WHOLE; a Linux or Windows app's
// directory changes places FILE BY FILE (38.372), since Windows refuses to rename a directory a
// running executable is in yet renames the executable itself — and Linux takes the same steps, so
// there is one swap for a directory.

import { mkdir, readdir, rename, rm } from 'node:fs/promises' // bun exposes no directory creation, listing, rename or removal of its own

import { log } from '#shared/log.ts'
import { messageOf } from '#shared/messageOf.ts'
import { retryWait } from '#shared/retryWait.ts'

import { sealedFetch } from './heldSeals.ts'
import { ran } from './ran.ts'
import {
    FEED_FILE,
    unpackedDirectory,
    type UpdateFeed,
    verifiedFeed,
} from './updateFeed.ts'

/** An update read, checked and unzipped, waiting for the app to quit. */
export type Staged = {
    version: string
    required: boolean
    notes: string | undefined
    /** The `.app`, the executable or the directory it unpacked to. */
    app: string
}

/** What a check found: nothing newer, an update staged, or why it staged none. */
export type Checked =
    | { outcome: 'current' }
    | { outcome: 'staged'; staged: Staged }
    | { outcome: 'unreachable'; reason: string }
    | { outcome: 'refused'; reason: string }

/** 38.142 — the longest a check waits, and the first wait after a feed that could not be read. */
export const CHECK_INTERVAL = 60 * 60 * 1000
export const RETRY_INTERVAL = 60 * 1000
/** 38.142 — how long after a check the app waking or coming to the front checks again. */
export const NUDGE_INTERVAL = 5 * 60 * 1000
const FEED_TIMEOUT = 30 * 1000
/** 38.333 — the answers of a feed that is there but not for this caller, or not there at all. */
const REFUSED_STATUSES = new Set([401, 403, 404])
/** What differs between the apps an update replaces: the Mac's `.app`, a directory, an executable. */
export type UpdateKind = {
    /** 38.364 — the target the feed must name, and stands below the update's address for. */
    target: string | undefined
    /** 38.368 — a version that never served here, and is not staged again. */
    refused: string | undefined
    /** Unpacks `archive` into `staging` and answers what it unpacked, or throws why it will not do. */
    unpack: (archive: string, staging: string) => Promise<string>
    /** Puts `staged` where `app` is, or throws with `app` as it was. */
    place: (staged: string, app: string) => Promise<void>
}

/** 38.142 — the Mac's `.app`. */
export const APP_BUNDLE: UpdateKind = {
    target: undefined,
    refused: undefined,
    unpack: unzippedApp,
    place: async (staged, app) => {
        await placedWhole(staged, app)
        await rm(`${app}${REPLACED}`, { recursive: true, force: true })
    },
}

/** 38.372 — a Linux or Windows app's directory, its feed naming `target`. */
export function directoryApp(target: string): UpdateKind {
    return {
        target,
        refused: undefined,
        unpack: unpackedDirectory,
        place: swapped,
    }
}

/** The `.app` unzipped from `archive` into `staging`. */
async function unzippedApp(archive: string, staging: string): Promise<string> {
    await ran(['ditto', '-x', '-k', archive, staging])
    const unzipped = (await readdir(staging)).find((entry) =>
        entry.endsWith('.app'),
    )
    if (unzipped === undefined)
        throw new Error(`${archive.slice(staging.length + 1)} holds no .app`)
    return `${staging}/${unzipped}`
}

const OFFERED_ALWAYS = async (): Promise<boolean> => true
const ZIP_TIMEOUT = 10 * 60 * 1000

const logged = log.named('update')

export class NativeUpdater {
    feed: URL
    publicKey: string
    /** The `.app` or directory this process runs from, or the executable it is, which an update replaces. */
    app: string
    version: string
    staged: Staged | undefined
    checking: Promise<Checked> | undefined
    /** Told of an update the moment it is staged, and of `undefined` where one staged is lost. */
    onStaged: (staged: Staged | undefined) => void
    /**
     * 38.142 — WALL-CLOCK milliseconds, read off `Date.now()`: a timer's clock stops while the Mac
     * sleeps, so a check due by one is pushed back by every night the app sleeps through.
     */
    lastChecked: number
    due: number
    /** Feeds that could not be read in a row, each doubling the wait before the next try. */
    unreachableInARow: number
    /** Aborted as the app quits, so a check reading a feed does not hold the install up. */
    stopping: AbortController
    /** 38.287 — the app whose kept seal each read carries, where the feed is that app's. */
    sealedFor: string | undefined
    /** 38.292, 38.330 — asked before each read: whether the feed is offered at all. */
    offered: () => Promise<boolean>
    kind: UpdateKind
    /** Told what each check found, once however many asked for it. */
    onChecked: (checked: Checked) => void

    constructor(options: {
        /** The address the feed stands below: at its root, or below the kind's target. */
        update: string
        publicKey: string
        app: string
        version: string
        kind: UpdateKind
        onStaged?: ((staged: Staged | undefined) => void) | undefined
        onChecked?: ((checked: Checked) => void) | undefined
        sealedFor?: string | undefined
        offered?: (() => Promise<boolean>) | undefined
    }) {
        const { update, kind } = options
        const below = kind.target === undefined ? '' : `${kind.target}/`
        this.feed = new URL(
            `${below}${FEED_FILE}`,
            update.endsWith('/') ? update : `${update}/`,
        )
        this.publicKey = options.publicKey
        this.app = options.app
        this.version = options.version
        this.staged = undefined
        this.checking = undefined
        this.onStaged = options.onStaged ?? (() => {})
        this.lastChecked = Number.NEGATIVE_INFINITY
        this.due = 0
        this.unreachableInARow = 0
        this.stopping = new AbortController()
        this.sealedFor = options.sealedFor
        this.offered = options.offered ?? OFFERED_ALWAYS
        this.kind = kind
        this.onChecked = options.onChecked ?? (() => {})
    }

    /**
     * 38.142 — checks now, and from here on whenever the wall clock says one is due: hourly, or
     * sooner after a feed that could not be read, which is why the clock is read as often as a retry
     * can come.
     */
    keepChecking(): void {
        void this.check()
        setInterval(() => void this.checkWhenDue(false), RETRY_INTERVAL)
    }

    /**
     * 38.142 — reads the feed, and stages what it names where it is newer than the app and than
     * what is staged; one check at a time, each logged.
     */
    check(): Promise<Checked> {
        this.checking ??= this.checked()
            // A fault past the feed — a staging folder that cannot be removed — is a check refused,
            // so it is reported (38.143) and the next is still scheduled.
            .catch((thrown: unknown): Checked => ({
                outcome: 'refused',
                reason: messageOf(thrown),
            }))
            .then((checked) => {
                this.checking = undefined
                const now = Date.now()
                this.lastChecked = now
                this.unreachableInARow =
                    checked.outcome === 'unreachable'
                        ? this.unreachableInARow + 1
                        : 0
                this.due =
                    now +
                    (this.unreachableInARow === 0
                        ? CHECK_INTERVAL
                        : retryWait(
                              this.unreachableInARow - 1,
                              RETRY_INTERVAL,
                              CHECK_INTERVAL,
                          ))
                logged(
                    checked.outcome === 'staged'
                        ? `${this.version}: staged ${checked.staged.version}`
                        : checked.outcome === 'current'
                          ? `${this.version}: current`
                          : `${this.version}: ${checked.outcome} ${checked.reason}`,
                )
                this.onChecked(checked)
                return checked
            })
        return this.checking
    }

    /**
     * 38.142 — checks where one is due by the wall clock, answering `undefined` where none is.
     * `nudged` — the Mac woke, or the app came to the front — makes one due `NUDGE_INTERVAL` after
     * the last.
     */
    checkWhenDue(
        nudged: boolean,
        now = Date.now(),
    ): Promise<Checked> | undefined {
        const due = nudged
            ? Math.min(this.due, this.lastChecked + NUDGE_INTERVAL)
            : this.due
        return now >= due ? this.check() : undefined
    }

    /** One read of the update: carrying the seal kept for `sealedFor`, where there is one. 38.287. */
    read(url: string | URL, init: RequestInit): Promise<Response> {
        return this.sealedFor === undefined
            ? fetch(url, init)
            : sealedFetch(this.sealedFor, String(url), init)
    }

    async checked(): Promise<Checked> {
        const { signal } = this.stopping
        const newest = this.staged?.version ?? this.version
        // 38.292 — a web build whose account says it keeps no release is not read.
        if (!(await this.offered())) return this.current()
        let answered: unknown
        try {
            const response = await this.read(this.feed, {
                cache: 'no-store',
                signal: AbortSignal.any([
                    signal,
                    AbortSignal.timeout(FEED_TIMEOUT),
                ]),
            })
            // 38.333 — a feed refused to this caller is no update, said to nobody.
            if (REFUSED_STATUSES.has(response.status)) return this.current()
            if (!response.ok)
                return {
                    outcome: 'unreachable',
                    reason: `${this.feed} answered ${response.status}`,
                }
            answered = await response.json()
        } catch (thrown) {
            return {
                outcome: 'unreachable',
                reason: `${this.feed} could not be read: ${messageOf(thrown)}`,
            }
        }
        const feed = await verifiedFeed(
            answered,
            this.publicKey,
            this.kind.target,
        )
        if (typeof feed === 'string')
            return { outcome: 'refused', reason: feed }
        // 38.142 — only forward: a feed rolled back to an older build leaves this one standing, and
        // one naming what is staged leaves that staged.
        if (Bun.semver.order(feed.version, newest) <= 0) return this.current()
        // 38.368.
        if (feed.version === this.kind.refused)
            return {
                outcome: 'refused',
                reason: `${feed.version} stopped before it served here, so ${this.version} was put back`,
            }
        const staging = `${this.app}.update`
        const unpackable = (thrown: unknown): Checked => ({
            outcome: 'refused',
            reason: `the update could not be unpacked beside ${this.app}: ${messageOf(thrown)}`,
        })
        // Made before the archive is read, so a folder nothing can be written in costs no download.
        try {
            await mkdir(staging, { recursive: true })
        } catch (thrown) {
            return unpackable(thrown)
        }
        const zip = await this.archive(feed)
        if (!(zip instanceof Uint8Array)) {
            // What is staged stands in it.
            if (this.staged === undefined)
                await rm(staging, { recursive: true, force: true })
            return zip
        }
        try {
            await rm(staging, { recursive: true, force: true })
            await Bun.write(`${staging}/${feed.file}`, zip)
            const app = await this.kind.unpack(
                `${staging}/${feed.file}`,
                staging,
            )
            this.staged = {
                version: feed.version,
                required: feed.required,
                notes: feed.notes ?? undefined,
                app,
            }
        } catch (thrown) {
            // On a volume that is read-only this fails as the unpacking did, and the reason said is that one's.
            await rm(staging, { recursive: true, force: true }).catch(() => {})
            // What was staged before was unpacked where this one failed to be.
            if (this.staged !== undefined) {
                this.staged = undefined
                this.onStaged(undefined)
            }
            return unpackable(thrown)
        }
        this.onStaged(this.staged)
        return { outcome: 'staged', staged: this.staged }
    }

    /** The archive `feed` names, or why it is not one to unpack. */
    async archive(feed: UpdateFeed): Promise<Uint8Array | Checked> {
        const { signal } = this.stopping
        const address = new URL(feed.file, this.feed)
        const zip = await this.read(address, {
            signal: AbortSignal.any([signal, AbortSignal.timeout(ZIP_TIMEOUT)]),
        })
            .then((response) =>
                response.ok
                    ? response.bytes()
                    : Promise.reject(response.status),
            )
            .catch(() => undefined)
        if (zip === undefined || signal.aborted)
            return {
                outcome: 'unreachable',
                reason: `${address} could not be read`,
            }
        // 38.143.
        return new Bun.CryptoHasher('sha256').update(zip).digest('hex') ===
            feed.sha256
            ? zip
            : {
                  outcome: 'refused',
                  reason: `${feed.file} is not the file the update feed signed`,
              }
    }

    /** No newer update read: what is staged stays staged. */
    current(): Checked {
        return this.staged === undefined
            ? { outcome: 'current' }
            : { outcome: 'staged', staged: this.staged }
    }

    /**
     * 38.144 — puts the staged update where this app is; answers whether it did, or throws with the
     * app that ran still there.
     */
    async install(): Promise<boolean> {
        this.stopping.abort()
        await this.checking
        const staged = this.staged
        if (staged === undefined) return false
        await this.kind.place(staged.app, this.app)
        this.staged = undefined
        await rm(`${this.app}.update`, { recursive: true, force: true })
        return true
    }
}

/** What a swap renames what it sets aside to. */
const REPLACED = '.replaced'

/**
 * Puts `staged` where `app` is, the app there set aside first, and back where the second rename
 * fails. What is set aside is the caller's to remove.
 */
export async function placedWhole(staged: string, app: string): Promise<void> {
    const replaced = `${app}${REPLACED}`
    await rm(replaced, { recursive: true, force: true })
    await rename(app, replaced)
    try {
        await rename(staged, app)
    } catch (thrown) {
        await rename(replaced, app)
        throw thrown
    }
}

/**
 * Moves each entry of `staged` into `app`, the one standing there set aside first — a running
 * executable included, which Windows renames and never removes — and every entry moved back where
 * one fails.
 */
async function swapped(staged: string, app: string): Promise<void> {
    const moved: string[] = []
    try {
        for (const entry of await readdir(staged)) {
            const standing = `${app}/${entry}`
            await rm(`${standing}${REPLACED}`, {
                recursive: true,
                force: true,
            })
            await rename(standing, `${standing}${REPLACED}`).catch(
                (thrown: NodeJS.ErrnoException) => {
                    if (thrown.code !== 'ENOENT') throw thrown
                },
            )
            moved.push(entry)
            await rename(`${staged}/${entry}`, standing)
        }
    } catch (thrown) {
        for (const entry of moved.reverse()) {
            const standing = `${app}/${entry}`
            await rm(standing, { recursive: true, force: true }).catch(() => {})
            await rename(`${standing}${REPLACED}`, standing).catch(() => {})
        }
        throw thrown
    }
    await clearReplaced(app)
}

/**
 * Removes what an earlier swap set aside in the directory `app`: on Windows the executable that was
 * running as it swapped stays until a launch after it, which calls this.
 */
export async function clearReplaced(app: string): Promise<void> {
    for (const entry of await readdir(app).catch(() => [] as string[]))
        if (entry.endsWith(REPLACED))
            await rm(`${app}/${entry}`, { recursive: true, force: true }).catch(
                () => {},
            )
}

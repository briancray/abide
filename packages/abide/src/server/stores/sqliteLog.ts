// 58.9 — A LOG KEPT IN SQLITE, one row per entry: the append face `store.sqlite` gives a `ledger`, and
// the log a `table`'s triggers write its changes to (47.23), so both are read by one reader (58.5).
//
// 58.18 — ONE POLL FOR EVERY LOG WATCHED IN THE PROCESS. bun:sqlite has no update hook, and a commit
// another connection makes is seen only by reading, so each watched log's last number is read every
// `LOOK_EVERY` ms — an index read, and nothing more where nothing moved. The poll runs while the app
// does, and is begun again by the next use of a log, so a closed database is never reopened by it —
// save where a read is waiting on a log, which outlasts the app's stop and is looked for past it.

import type { Logged, LogStore } from '#shared/ledger.ts'
import { namedLogger } from '#shared/log.ts'
import { appStopSignal } from '#shared/reactive/abortSignal.ts'
import { unrefTimer } from '#shared/reactive/unrefTimer.ts'

import { outside } from '../outside.ts'
import {
    acquirerOf,
    all,
    type Body,
    chain,
    type Dialect,
    type Driver,
    exec,
    first,
    type Reachable,
    run,
    transaction,
} from '../sqlBody.ts'

/** 58.18 — how often each watched log's last number is read. */
const LOOK_EVERY = 50

/** 58.18 — the look of each log watched in this process, and the one timer making them. */
const WATCHED = new Set<() => void | Promise<void>>()
let timer: ReturnType<typeof setInterval> | undefined
/** 58.18 — reads waiting past a watched log's last entry: while one is, the poll outlasts a stop. */
let held = 0

const LOOK_LOG = namedLogger('abide:table')

function toldWhatThrew(thrown: unknown): void {
    LOOK_LOG.warning('a change was told to what threw.', thrown)
}

function resume(): void {
    if (
        timer !== undefined ||
        WATCHED.size === 0 ||
        (held === 0 && appStopSignal().aborted)
    )
        return
    // 47.64 — begun outside whatever scope asked first.
    timer = outside(() =>
        setInterval(() => {
            if (appStopSignal().aborted) {
                // Nothing is looked at while the app stops, so a database its stop closes stays closed.
                if (held > 0) return
                clearInterval(timer)
                timer = undefined
                return
            }
            for (const look of WATCHED)
                // 58.22 — one log's listener throwing keeps no other log from its look.
                try {
                    const looked = look()
                    if (looked instanceof Promise) looked.catch(toldWhatThrew)
                } catch (thrown) {
                    toldWhatThrew(thrown)
                }
        }, LOOK_EVERY),
    )
    unrefTimer(timer)
}

/**
 * 58.9 — the log's tables: a row per entry, the cursors, how far a trim has let go — so the numbering
 * carries on past entries let go (58.2) — and the log's own name, which tells one file's log from
 * another's (58.17).
 */
export function* logTables(driver: Driver, table: string): Body<void> {
    const { param: p, number } = driver.dialect
    yield* settingUp(driver, function* () {
        yield* exec(
            `CREATE TABLE IF NOT EXISTS ${table}_log (log TEXT NOT NULL, seq ${number} NOT NULL, at ${number} NOT NULL, key TEXT, entry TEXT NOT NULL, PRIMARY KEY (log, seq))`,
        )
        yield* exec(
            `CREATE UNIQUE INDEX IF NOT EXISTS ${table}_log_key ON ${table}_log (log, key) WHERE key IS NOT NULL`,
        )
        yield* exec(
            `CREATE TABLE IF NOT EXISTS ${table}_cursor (log TEXT NOT NULL, name TEXT NOT NULL, seq ${number} NOT NULL, PRIMARY KEY (log, name))`,
        )
        yield* exec(
            `CREATE TABLE IF NOT EXISTS ${table}_trimmed (log TEXT PRIMARY KEY, through ${number} NOT NULL)`,
        )
        yield* exec(
            `CREATE TABLE IF NOT EXISTS ${table}_origin (id TEXT NOT NULL)`,
        )
        yield* run(
            `INSERT INTO ${table}_origin (id) SELECT ${p(1)} WHERE NOT EXISTS (SELECT 1 FROM ${table}_origin)`,
            [crypto.randomUUID()],
        )
    })
}

/**
 * `body`'s DDL made by one connection at a time, where the database would let two at once:
 * `IF NOT EXISTS` is no guard against another making the same table in the same moment.
 */
export function* settingUp(driver: Driver, body: () => Body<void>): Body<void> {
    if (driver.dialect.lock === undefined) return yield* body()
    yield* transaction(function* () {
        yield* locked(driver, 'abide', 'setup')
        yield* body()
    })
}

/**
 * 58.2 — appends to the log `log` names in `table`, one at a time until the transaction ends, where
 * the database would let two take the same number.
 */
export function* locked(
    driver: Driver,
    table: string,
    log: string,
): Body<void> {
    const { lock, param } = driver.dialect
    if (lock !== undefined) yield* all(lock(param(1)), [`${table}:${log}`])
}

/** 58.2 — the SQL answering `log`'s last number, kept or let go, given `log` as its one binding. */
export function lastSql(dialect: Dialect, table: string, log: string): string {
    return `${dialect.greatest}(COALESCE((SELECT MAX(seq) FROM ${table}_log WHERE log = ${log}), 0), COALESCE((SELECT through FROM ${table}_trimmed WHERE log = ${log}), 0))`
}

/** A log kept in SQL: the append face, its last number, and the watch's own look. */
export type SqliteLog = LogStore & {
    last: () => number | Promise<number>
    origin: () => string | Promise<string>
    look: () => void | Promise<void>
    resume: () => void
}

/**
 * The log named `log` in `<table>_log`, in the database `acquire` hands back.
 *
 * Beside the append face: `look` reads the last number now and tells the watch where it moved, for a
 * write made in this process that is heard at once rather than on the poll; `resume` begins the poll
 * again once the app's stop ended it.
 */
export function sqliteLog(
    database: Reachable,
    table: string,
    log: () => string,
): SqliteLog {
    const acquire = acquirerOf(database)
    function* lastOf(driver: Driver): Body<number> {
        const row = yield* first<{ last: number }>(
            `SELECT ${lastSql(driver.dialect, table, driver.dialect.numbered(1))} AS last`,
            [log()],
        )
        return (row as { last: number }).last
    }
    // 58.18 — the last number the watch has passed, the database it was read from — a number read
    // in one says nothing of another (58.17) — and those told it moved.
    let seen: number | undefined
    let seenIn: object | undefined
    const listeners = new Set<() => void>()
    // 58.21 — each read waiting on this log.
    const waits = new Set<() => void>()
    // Made in each database the opener hands back; inside a transaction made again at the next use,
    // since its rollback unmakes them.
    let prepared: object | undefined
    let origin: { root: object; id: string } | undefined
    function* ready(driver: Driver): Body<void> {
        if (driver.root !== prepared) {
            yield* logTables(driver, table)
            if (!driver.inTransaction()) prepared = driver.root
        }
        if (listeners.size > 0) {
            if (seen === undefined && !driver.inTransaction()) {
                seen = yield* lastOf(driver)
                seenIn = driver.root
            }
            resume()
        }
    }
    const using = <T>(body: (driver: Driver) => Body<T>): T | Promise<T> =>
        chain(acquire(), (driver) =>
            driver.run(
                (function* (): Body<T> {
                    yield* ready(driver)
                    return yield* body(driver)
                })(),
            ),
        )
    // 58.21 — a log that cannot be read, its database closed among them: each waiting read is woken to
    // read it, and errors with what that throws. One that can be read again waits on.
    const wake = (): void => {
        for (const waiting of [...waits]) waiting()
    }
    const heard = (read: { driver: Driver; now: number } | undefined): void => {
        if (read === undefined) return
        const { driver, now } = read
        const moved =
            seen !== undefined && (now !== seen || driver.root !== seenIn)
        seen = now
        seenIn = driver.root
        if (!moved) return
        // 58.22 — every listener is told, and the first throw is the look's once they are.
        const thrown: unknown[] = []
        for (const listener of [...listeners])
            try {
                listener()
            } catch (error) {
                thrown.push(error)
            }
        if (thrown.length > 0) throw thrown[0]
    }
    // A look answering a promise is not begun again until it settles.
    let looking: Promise<void> | undefined
    const look = (): void | Promise<void> => {
        if (looking !== undefined) return looking
        let read:
            | { driver: Driver; now: number }
            | undefined
            | Promise<{ driver: Driver; now: number } | undefined>
        try {
            read = chain(acquire(), (driver) =>
                // 47.41 — an open transaction's appends are not yet anyone's to hear.
                driver.inTransaction()
                    ? undefined
                    : chain(driver.run(lastOf(driver)), (now) => ({
                          driver,
                          now,
                      })),
            )
        } catch {
            wake()
            return
        }
        if (!(read instanceof Promise)) return heard(read)
        looking = read.then(heard, wake).finally(() => {
            looking = undefined
        })
        return looking
    }
    return {
        append: (entry, entryKey, at) =>
            using(function* (driver) {
                const p = driver.dialect.param
                const name = log()
                // One transaction: the number read and the row written are one step, so two appends
                // never take the same number.
                return yield* transaction(function* () {
                    yield* locked(driver, table, name)
                    if (entryKey !== undefined) {
                        const kept = yield* first<{ seq: number }>(
                            `SELECT seq FROM ${table}_log WHERE log = ${p(1)} AND key = ${p(2)}`,
                            [name, entryKey],
                        )
                        if (kept !== undefined) return kept.seq
                    }
                    const seq = (yield* lastOf(driver)) + 1
                    yield* run(
                        `INSERT INTO ${table}_log (log, seq, at, key, entry) VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4)}, ${p(5)})`,
                        [
                            name,
                            seq,
                            at,
                            entryKey ?? null,
                            JSON.stringify(entry),
                        ],
                    )
                    return seq
                })
            }),
        appendAt: (entry, expected, at) =>
            using(function* (driver) {
                const p = driver.dialect.param
                return yield* transaction(function* () {
                    yield* locked(driver, table, log())
                    if ((yield* lastOf(driver)) !== expected) return undefined
                    yield* run(
                        `INSERT INTO ${table}_log (log, seq, at, key, entry) VALUES (${p(1)}, ${p(2)}, ${p(3)}, NULL, ${p(4)})`,
                        [log(), expected + 1, at, JSON.stringify(entry)],
                    )
                    return expected + 1
                })
            }),
        since: (seq) =>
            using(function* (driver) {
                const p = driver.dialect.param
                const rows = yield* all<{
                    seq: number
                    at: number
                    entry: string
                }>(
                    `SELECT seq, at, entry FROM ${table}_log WHERE log = ${p(1)} AND seq > ${p(2)} ORDER BY seq LIMIT 256`,
                    [log(), seq],
                )
                const entries: Logged<unknown>[] = []
                for (const row of rows)
                    entries.push({
                        seq: row.seq,
                        at: row.at,
                        entry: JSON.parse(row.entry),
                    })
                return entries
            }),
        last: () => using(lastOf),
        position: (cursor, seq) =>
            using(function* (driver) {
                const p = driver.dialect.param
                const name = log()
                if (seq !== undefined)
                    yield* run(
                        `INSERT INTO ${table}_cursor (log, name, seq) VALUES (${p(1)}, ${p(2)}, ${p(3)}) ON CONFLICT(log, name) DO UPDATE SET seq = excluded.seq`,
                        [name, cursor, seq],
                    )
                const row = yield* first<{ seq: number }>(
                    `SELECT seq FROM ${table}_cursor WHERE log = ${p(1)} AND name = ${p(2)}`,
                    [name, cursor],
                )
                return row?.seq ?? 0
            }),
        trim: (through) =>
            using(function* (driver) {
                const { param: p, greatest } = driver.dialect
                const name = log()
                // 58.2 — how far the trim let go is kept, so the next append numbers past it.
                yield* transaction(function* () {
                    yield* locked(driver, table, name)
                    yield* run(
                        `DELETE FROM ${table}_log WHERE log = ${p(1)} AND seq <= ${p(2)}`,
                        [name, through],
                    )
                    yield* run(
                        `INSERT INTO ${table}_trimmed (log, through) VALUES (${p(1)}, ${p(2)}) ON CONFLICT (log) DO UPDATE SET through = ${greatest}(${table}_trimmed.through, excluded.through)`,
                        [name, through],
                    )
                })
            }),
        // 58.17 — the file's log, read once per database.
        origin: () =>
            using(function* (driver) {
                if (origin?.root !== driver.root)
                    origin = {
                        root: driver.root,
                        id: (
                            (yield* first<{ id: string }>(
                                `SELECT id FROM ${table}_origin`,
                            )) as { id: string }
                        ).id,
                    }
                return origin.id
            }),
        // 58.18 — a watch begins at the log's next use, so a ledger made at import opens nothing.
        watch: (changed) => {
            listeners.add(changed)
            WATCHED.add(look)
            return () => {
                listeners.delete(changed)
                if (listeners.size === 0) {
                    WATCHED.delete(look)
                    seen = undefined
                    seenIn = undefined
                }
            }
        },
        // 58.18 — a read waiting on the log keeps it looked for until it is woken.
        hold: (wake) => {
            held += 1
            waits.add(wake)
            resume()
            return () => {
                held -= 1
                waits.delete(wake)
            }
        },
        look,
        resume: () => {
            if (listeners.size === 0) return
            if (seen === undefined) {
                const looked = look()
                if (looked instanceof Promise) looked.catch(toldWhatThrew)
            }
            resume()
        },
    }
}

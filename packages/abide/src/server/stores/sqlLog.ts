// 58.9 — A LOG KEPT IN SQLITE, one row per entry: the append face `store.database` gives a `ledger`, and
// the log a `table`'s triggers write its changes to (47.23), so both are read by one reader (58.5).
//
// 58.18 — ONE POLL FOR EVERY LOG WATCHED IN THE PROCESS. bun:sqlite has no update hook, and a commit
// another connection makes is seen only by reading, so each `Database` watched is asked what it has counted
// every `LOOK_EVERY` ms, once however many logs and values it holds, and only where that moved is a
// log's last number read. The poll runs while the app
// does, and is begun again by the next use of a log or call of a table's `rpc` (47.59), so a closed
// database is never reopened by it — save where a read is waiting on a log, which outlasts the app's
// stop and is looked for past it.

import type { Database } from 'bun:sqlite'

import type { Logged, LogStore } from '#shared/ledger.ts'
import { namedLogger } from '#shared/log.ts'
import { LOG_PAGE } from '#shared/LOG_PAGE.ts'
import { appStopSignal } from '#shared/reactive/abortSignal.ts'
import { unrefTimer } from '#shared/reactive/unrefTimer.ts'

/** 58.18 — how often each watched log's last number is read. */
const LOOK_EVERY = 50

/** What says whether anything in a `Database` moved. */
type Counts = (db: Database) => string

/** A look, handed by the poll what it has counted already; one asked for at once is handed nothing. */
type Look = (counts?: Counts) => void

/** 8.45, 58.18 — the look of each log and each value watched in this process, and the one timer making them. */
const WATCHED = new Set<Look>()
let timer: ReturnType<typeof setInterval> | undefined
/** 58.18 — reads waiting past a watched log's last entry: while one is, the poll outlasts a stop. */
let held = 0

const LOOK_LOG = namedLogger('abide:table')

/** Begins the poll, where anything is watched and the app is not stopping. */
export function resumeLooks(): void {
    if (
        timer !== undefined ||
        WATCHED.size === 0 ||
        (held === 0 && appStopSignal().aborted)
    )
        return
    timer = setInterval(() => {
        if (appStopSignal().aborted) {
            // Nothing is looked at while the app stops, so a database its stop closes stays closed.
            if (held > 0) return
            clearInterval(timer)
            timer = undefined
            return
        }
        // One read per `Database` per poll: every key kept in it asks the same question. It is made
        // ahead of any row, so what is committed after it is a move at the next poll.
        const counted = new Map<Database, string>()
        const counts = (db: Database): string => {
            let moves = counted.get(db)
            if (moves === undefined) {
                moves = movesOf(db)
                counted.set(db, moves)
            }
            return moves
        }
        for (const look of WATCHED)
            // 58.22 — one log's listener throwing keeps no other log from its look.
            try {
                look(counts)
            } catch (thrown) {
                LOOK_LOG.warning('a change was told to what threw.', thrown)
            }
    }, LOOK_EVERY)
    unrefTimer(timer)
}

/** Has the poll make `look` until the function it answers is called. */
export function lookedFor(look: Look): () => void {
    WATCHED.add(look)
    return () => {
        WATCHED.delete(look)
    }
}

/** What SQLite has counted: the commits of other connections, and the rows this one has changed. */
export function movesOf(db: Database): string {
    const [others, own] = db
        .query(
            'SELECT data_version, total_changes() FROM pragma_data_version()',
        )
        .values()[0] as [number, number]
    return `${others} ${own}`
}

/** 58.22 — every listener is told, and the first throw is the look's once they are. */
export function tellEach<Told extends unknown[]>(
    listeners: ReadonlySet<(...told: Told) => void>,
    ...told: Told
): void {
    const thrown: unknown[] = []
    for (const listener of [...listeners])
        try {
            listener(...told)
        } catch (error) {
            thrown.push(error)
        }
    if (thrown.length > 0) throw thrown[0]
}

/**
 * 58.9 — the log's tables in `db`: a row per entry, the cursors, how far a trim has let go — so the
 * numbering carries on past entries let go (58.2) — and the log's own name, which tells one file's
 * log from another's (58.17).
 */
export function logTables(db: Database, table: string): void {
    db.run(
        `CREATE TABLE IF NOT EXISTS ${table}_log (log TEXT NOT NULL, seq INTEGER NOT NULL, at INTEGER NOT NULL, key TEXT, entry TEXT NOT NULL, PRIMARY KEY (log, seq))`,
    )
    db.run(
        `CREATE UNIQUE INDEX IF NOT EXISTS ${table}_log_key ON ${table}_log (log, key) WHERE key IS NOT NULL`,
    )
    db.run(
        `CREATE TABLE IF NOT EXISTS ${table}_cursor (log TEXT NOT NULL, name TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (log, name))`,
    )
    db.run(
        `CREATE TABLE IF NOT EXISTS ${table}_trimmed (log TEXT PRIMARY KEY, through INTEGER NOT NULL)`,
    )
    db.run(`CREATE TABLE IF NOT EXISTS ${table}_origin (id TEXT NOT NULL)`)
    db.query(
        `INSERT INTO ${table}_origin (id) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM ${table}_origin)`,
    ).run(crypto.randomUUID())
}

/**
 * 8.25, 47.52 — the connection `acquire` hands back, `make` run in each `Database` it is new to: a
 * reopened `:memory:` holds none of what the last one did, and one made inside a transaction is made
 * again at the next use, since its rollback unmakes it.
 */
export function madeIn(
    acquire: () => Database,
    make: (db: Database) => void,
): () => Database {
    let prepared: Database | undefined
    return () => {
        const db = acquire()
        if (db !== prepared) {
            make(db)
            if (!db.inTransaction) prepared = db
        }
        return db
    }
}

/** 58.2 — the SQL answering `log`'s last number, kept or let go, given `log` as its one binding. */
export function lastSql(table: string, log: string): string {
    return `MAX(COALESCE((SELECT MAX(seq) FROM ${table}_log WHERE log = ${log}), 0), COALESCE((SELECT through FROM ${table}_trimmed WHERE log = ${log}), 0))`
}

/** A log kept in SQLite: the append face, its last number read at once, and the watch's own look. */
export type SqlLog = Omit<LogStore, 'last' | 'origin' | 'watch'> & {
    /**
     * Calls `changed` with the last number passed before, so what moved can be read past it — or
     * `undefined` where the log is now another's (58.17), which that number says nothing of.
     */
    watch: (changed: (from: number | undefined) => void) => () => void
    last: () => number
    origin: () => string
    look: () => void
    resume: () => void
}

/**
 * The log named `log` in `<table>_log`, in the `Database` `acquire` hands back.
 *
 * Beside the append face: `look` reads the last number now and tells the watch where it moved, for a
 * write made in this process that is heard at once rather than on the poll; `resume` begins the poll
 * again once the app's stop ended it.
 */
export function sqlLog(
    acquire: () => Database,
    table: string,
    log: () => string,
): SqlLog {
    const last = `SELECT ${lastSql(table, '?1')} AS last`
    const lastOf = (db: Database): number =>
        (db.query(last).get(log()) as { last: number }).last
    // 58.18 — the last number the watch has passed, the `Database` it was read from — a number read
    // in one says nothing of another (58.17) — and those told it moved.
    let seen: number | undefined
    let seenIn: Database | undefined
    let seenOrigin: string | undefined
    // What the `Database` had counted at the poll's last look, which reads nothing until it moves.
    let looked: { db: Database; moves: string } | undefined
    const listeners = new Set<(from: number | undefined) => void>()
    // 58.21 — each read waiting on this log.
    const waits = new Set<() => void>()
    let origin: { db: Database; id: string } | undefined
    const made = madeIn(acquire, (db) => logTables(db, table))
    // 58.17 — the file's log, read once per `Database`.
    const originOf = (db: Database): string => {
        if (origin?.db !== db)
            origin = {
                db,
                id: (
                    db.query(`SELECT id FROM ${table}_origin`).get() as {
                        id: string
                    }
                ).id,
            }
        return origin.id
    }
    // 58.18 — until it is, the poll another log began neither opens this one nor asks for its rows.
    let used = false
    const passed = (db: Database, now: number): void => {
        if (db !== seenIn) seenOrigin = originOf(db)
        seen = now
        seenIn = db
    }
    const connection = (): Database => {
        used = true
        const db = made()
        if (listeners.size > 0) {
            if (seen === undefined && !db.inTransaction) passed(db, lastOf(db))
            resumeLooks()
        }
        return db
    }
    const look: Look = (counts) => {
        if (!used) return
        let db: Database
        let now: number
        try {
            db = acquire()
            // 47.41 — an open transaction's appends are not yet anyone's to hear.
            if (db.inTransaction) return
            const moves = counts?.(db)
            if (
                moves !== undefined &&
                looked?.db === db &&
                looked.moves === moves
            )
                return
            now = lastOf(db)
            if (moves !== undefined) looked = { db, moves }
        } catch {
            // 58.21 — a log that cannot be read, its `Database` closed among them: each waiting read is
            // woken to read it, and errors with what that throws. One that can be read again waits on.
            for (const wake of [...waits]) wake()
            return
        }
        const before = seen
        const beforeOrigin = seenOrigin
        const moved = before !== undefined && (now !== before || db !== seenIn)
        passed(db, now)
        if (!moved) return
        tellEach(listeners, seenOrigin === beforeOrigin ? before : undefined)
    }
    return {
        append: (entry, entryKey, at) => {
            const db = connection()
            const name = log()
            // One transaction: the number read and the row written are one step, so two appends never
            // take the same number. 47.63 — immediate, since a read made to write waits for no one.
            return db
                .transaction((): number => {
                    if (entryKey !== undefined) {
                        const kept = db
                            .query(
                                `SELECT seq FROM ${table}_log WHERE log = ? AND key = ?`,
                            )
                            .get(name, entryKey) as { seq: number } | null
                        if (kept !== null) return kept.seq
                    }
                    const seq = lastOf(db) + 1
                    db.query(
                        `INSERT INTO ${table}_log (log, seq, at, key, entry) VALUES (?, ?, ?, ?, ?)`,
                    ).run(
                        name,
                        seq,
                        at,
                        entryKey ?? null,
                        JSON.stringify(entry),
                    )
                    return seq
                })
                .immediate()
        },
        appendAt: (entry, expected, at) => {
            const db = connection()
            return db
                .transaction((): number | undefined => {
                    if (lastOf(db) !== expected) return undefined
                    db.query(
                        `INSERT INTO ${table}_log (log, seq, at, key, entry) VALUES (?, ?, ?, NULL, ?)`,
                    ).run(log(), expected + 1, at, JSON.stringify(entry))
                    return expected + 1
                })
                .immediate()
        },
        since: (seq) => {
            const rows = connection()
                .query(
                    `SELECT seq, at, entry FROM ${table}_log WHERE log = ? AND seq > ? ORDER BY seq LIMIT ${LOG_PAGE}`,
                )
                .all(log(), seq) as { seq: number; at: number; entry: string }[]
            const entries: Logged<unknown>[] = []
            for (const row of rows)
                entries.push({
                    seq: row.seq,
                    at: row.at,
                    entry: JSON.parse(row.entry),
                })
            return entries
        },
        last: () => lastOf(connection()),
        position: (cursor, seq) => {
            const db = connection()
            const name = log()
            if (seq !== undefined)
                db.query(
                    `INSERT INTO ${table}_cursor (log, name, seq) VALUES (?, ?, ?) ON CONFLICT(log, name) DO UPDATE SET seq = excluded.seq`,
                ).run(name, cursor, seq)
            const row = db
                .query(
                    `SELECT seq FROM ${table}_cursor WHERE log = ? AND name = ?`,
                )
                .get(name, cursor) as { seq: number } | null
            return row?.seq ?? 0
        },
        trim: (through) => {
            const db = connection()
            const name = log()
            // 58.2 — how far the trim let go is kept, so the next append numbers past it.
            db.transaction(() => {
                db.query(
                    `DELETE FROM ${table}_log WHERE log = ? AND seq <= ?`,
                ).run(name, through)
                db.query(
                    `INSERT INTO ${table}_trimmed (log, through) VALUES (?1, ?2) ON CONFLICT (log) DO UPDATE SET through = MAX(through, ?2)`,
                ).run(name, through)
            })()
        },
        origin: () => originOf(connection()),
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
                    looked = undefined
                }
            }
        },
        // 58.18 — a read waiting on the log keeps it looked for until it is woken.
        hold: (wake) => {
            held += 1
            waits.add(wake)
            looked = undefined
            resumeLooks()
            return () => {
                held -= 1
                waits.delete(wake)
            }
        },
        look: () => look(),
        resume: () => {
            if (listeners.size === 0) return
            used = true
            if (seen === undefined) look()
            resumeLooks()
        },
    }
}

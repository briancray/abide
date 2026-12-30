import type { Database } from 'bun:sqlite'

import type { LogStore } from '#shared/ledger.ts'
import type { Store } from '#shared/reactive/Reactive.ts'
import type { Schema } from '#shared/Schema.ts'
import {
    expiresAfter,
    formerKeyMover,
    storedValue,
    storeKey,
} from '#shared/storedValue.ts'

import { database as openDatabase } from '../database.ts'
import { SQL_IDENTIFIER } from '../SQL_IDENTIFIER.ts'
import {
    lookedFor,
    madeIn,
    movesOf,
    resumeLooks,
    sqlLog,
    tellEach,
} from './sqlLog.ts'

/** 8.41 — one opener per string a store names, so a `Keyed` building a store per entry opens one file. */
const OPENERS = new Map<string, () => Database>()

/**
 * A `Store` kept in a row of a `bun:sqlite` table, under `key`.
 *
 * `database` is an opener — `database(…)`'s, called at each `get` and `set`, so a store outlives the
 * `Database` an app's stop closes (8.41) — a string `database(…)` opens (8.42), or a `Database` the
 * app holds itself.
 *
 * 8.25, 8.29 — the table is made where it is missing, and its shape is the store's: the key, the value as
 * JSON, and the deadline 8.26 reads, as epoch milliseconds or `NULL` for never.
 *
 * 58.9 — AND AN APPEND FACE, for a `ledger`: a row per entry in `<table>_log` under the same key, and
 * a row per named cursor in `<table>_cursor`, so an append is one row however long the log is.
 *
 * 8.45, 58.18 — AND ONE WATCH FOR THE KEY, as `store.redis` has: its value written, by another connection
 * or another store of this one, or its log appended to.
 */
export function database<Stored>(
    database: Database | (() => Database) | string,
    key: string,
    options?: {
        /** 8.25 — the table it keeps the value in. `abide_store` by default. */
        table?: string | undefined
        /** 8.27 — what checks the value `get` reads before it is restored. */
        schema?: Schema<Stored> | undefined
    },
): Store<Stored> & LogStore {
    const table = options?.table ?? 'abide_store'
    if (!SQL_IDENTIFIER.test(table))
        throw new Error(
            `store.database's table ${JSON.stringify(table)} is not an SQL identifier.`,
        )
    const acquire =
        typeof database === 'string'
            ? openerOf(database)
            : typeof database === 'function'
              ? database
              : () => database
    // Made at the first `get` or `set` rather than here, so an opener reading `config.get()` is called
    // no sooner than the app would call it.
    const connection = madeIn(acquire, (db) =>
        db.run(
            `CREATE TABLE IF NOT EXISTS ${table} (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER)`,
        ),
    )
    // 8.44 — the row and the log kept under the former key, each where nothing is kept under this one.
    const moveFormer = formerKeyMover(key, (former, current) => {
        const db = connection()
        // 47.63.
        db.transaction(() => {
            movedRows(db, table, 'key', former, current)
            for (const logged of ['log', 'cursor', 'trimmed'])
                movedRows(db, `${table}_${logged}`, 'log', former, current)
        }).immediate()
    })
    const keyed = (): string => {
        moveFormer()
        return storeKey(key)
    }
    const schema = options?.schema as Schema<unknown> | undefined
    const rowOf = (db: Database, stored: string): Row | null =>
        db
            .query(`SELECT value, expires FROM ${table} WHERE key = ?`)
            .get(stored) as Row | null
    // 8.45 — the row as this store last read or wrote it, and what SQLite had counted then.
    const listeners = new Set<() => void>()
    let seen: { db: Database; text: string; moves: string } | undefined
    let forgetLook: (() => void) | undefined
    // `moves` is counted AHEAD of a read, and within a write: one another connection commits after that
    // is a move at the next look, where counted later it was one already seen.
    const passed = (db: Database, row: Row | null, moves: string): void => {
        seen = { db, text: textOf(row), moves }
        resumeLooks()
    }
    const look = (counts = movesOf): void => {
        if (seen === undefined) return
        let db: Database
        let row: Row | null
        let moves: string
        try {
            db = acquire()
            // 47.41 — an open transaction's write is not yet anyone's to hear.
            if (db.inTransaction) return
            // THE ROW IS READ ONLY WHERE SOMETHING MOVED: a large value read every look is its whole
            // text, where the two counts are nothing.
            moves = counts(db)
            if (db === seen.db && moves === seen.moves) return
            row = connection() === db ? rowOf(db, keyed()) : null
        } catch {
            return
        }
        const before = seen.text
        passed(db, row, moves)
        if (textOf(row) !== before) tellEach(listeners)
    }
    const log = sqlLog(acquire, table, keyed)
    return {
        get: () => {
            const stored = keyed()
            const db = connection()
            const moves = listeners.size === 0 ? undefined : movesOf(db)
            const row = rowOf(db, stored)
            if (moves !== undefined) passed(db, row, moves)
            if (row === null) return undefined
            const value = storedValue(
                { value: JSON.parse(row.value), expires: row.expires },
                schema,
                `${table}[${JSON.stringify(stored)}]`,
            )
            // 8.26 — a row past its deadline is gone, not merely skipped.
            if (value === undefined)
                db.query(`DELETE FROM ${table} WHERE key = ?`).run(stored)
            return value as Stored | undefined
        },
        set: (value, retention) => {
            const db = connection()
            const row: Row = {
                value: JSON.stringify(value),
                expires: expiresAfter(retention.ttl),
            }
            const stored = keyed()
            const write = (): void => {
                db.query(
                    `INSERT INTO ${table} (key, value, expires) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires = excluded.expires`,
                ).run(stored, row.value, row.expires)
            }
            if (listeners.size === 0) return write()
            passed(
                db,
                row,
                db.transaction(() => {
                    write()
                    return movesOf(db)
                })(),
            )
        },
        // 58.9 — the append face, under the same key.
        ...log,
        watch: (changed) => {
            const unheard = log.watch(changed)
            if (listeners.size === 0) forgetLook = lookedFor(look)
            listeners.add(changed)
            return () => {
                unheard()
                listeners.delete(changed)
                if (listeners.size > 0) return
                seen = undefined
                forgetLook?.()
            }
        },
    }
}

/** A value as its table keeps it. */
type Row = { value: string; expires: number | null }

function textOf(row: Row | null): string {
    return row === null ? '' : `${row.expires} ${row.value}`
}

/** Re-keys `table`'s rows under `former` to `current`, where the table exists and holds none under `current`. */
function movedRows(
    db: Database,
    table: string,
    column: string,
    former: string,
    current: string,
): void {
    const exists = db
        .query(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`)
        .get(table)
    if (exists === null) return
    db.query(
        `UPDATE ${table} SET ${column} = ?2 WHERE ${column} = ?1 AND NOT EXISTS (SELECT 1 FROM ${table} WHERE ${column} = ?2)`,
    ).run(former, current)
}

function openerOf(file: string): () => Database {
    let opened = OPENERS.get(file)
    if (opened === undefined) {
        opened = openDatabase(file)
        OPENERS.set(file, opened)
    }
    return opened
}

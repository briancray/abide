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
import { sqlLog } from './sqlLog.ts'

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
 * a row per named cursor in `<table>_cursor`, so an append is one row however long the log is; 58.18 —
 * and a watch, hearing what another connection appends.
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
    // 8.25 — made in each `Database` the opener hands back, since a reopened `:memory:` holds none; and
    // at the first `get` or `set` rather than here, so an opener reading `config.get()` is called no sooner
    // than the app would call it.
    let prepared: Database | undefined
    const connection = (): Database => {
        const db = acquire()
        if (db !== prepared) {
            db.run(
                `CREATE TABLE IF NOT EXISTS ${table} (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER)`,
            )
            // 8.25 — one made in a transaction goes with it where that rolls back.
            if (!db.inTransaction) prepared = db
        }
        return db
    }
    // 8.44 — the row and the log kept under the former key, each where nothing is kept under this one.
    const moveFormer = formerKeyMover(key, (former, current) => {
        const db = connection()
        db.transaction(() => {
            movedRows(db, table, 'key', former, current)
            for (const logged of ['log', 'cursor', 'trimmed'])
                movedRows(db, `${table}_${logged}`, 'log', former, current)
        })()
    })
    const keyed = (): string => {
        moveFormer()
        return storeKey(key)
    }
    const schema = options?.schema as Schema<unknown> | undefined
    return {
        get: () => {
            const stored = keyed()
            const db = connection()
            const row = db
                .query(`SELECT value, expires FROM ${table} WHERE key = ?`)
                .get(stored) as { value: string; expires: number | null } | null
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
            connection()
                .query(
                    `INSERT INTO ${table} (key, value, expires) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires = excluded.expires`,
                )
                .run(
                    keyed(),
                    JSON.stringify(value),
                    expiresAfter(retention.ttl),
                )
        },
        // 58.9, 58.18 — the append face, under the same key.
        ...sqlLog(acquire, table, keyed),
    }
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

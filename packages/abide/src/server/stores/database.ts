import type { Database } from 'bun:sqlite'

import type { SQL } from 'bun'

import type { LogStore } from '#shared/ledger.ts'
import type { Store } from '#shared/reactive/Reactive.ts'
import type { Schema } from '#shared/Schema.ts'
import { expiresAfter, storedValue, storeKey } from '#shared/storedValue.ts'

import { database as openDatabase } from '../database.ts'
import type { PostgresOpener } from '../postgresDatabase.ts'
import { SQL_IDENTIFIER } from '../SQL_IDENTIFIER.ts'
import {
    acquirerOf,
    type Body,
    chain,
    type Driver,
    exec,
    first,
    run,
} from '../sqlBody.ts'
import { settingUp, sqlLog } from './sqlLog.ts'

/** 8.41 — one opener per string a store names, so a `Keyed` building a store per entry opens one file. */
const OPENERS = new Map<string, () => Database>()

/**
 * A `Store` kept in a row of a table of the app's database, under `key` — SQLite's, or Postgres's,
 * where each call answers a promise (47.58).
 *
 * `database` is an opener — `database(…)`'s, called at each `get` and `set`, so a store outlives the
 * database an app's stop closes (8.41) — a string `database(…)` opens as a SQLite file (8.42), or a
 * `Database` or `Bun.SQL` the app holds itself.
 *
 * 8.25, 8.29 — the table is made where it is missing, and its shape is the store's: the key, the value as
 * JSON, and the deadline 8.26 reads, as epoch milliseconds or `NULL` for never.
 *
 * 58.9 — AND AN APPEND FACE, for a `ledger`: a row per entry in `<table>_log` under the same key, and
 * a row per named cursor in `<table>_cursor`, so an append is one row however long the log is; 58.18 —
 * and a watch, hearing what another connection appends.
 */
export function database<Stored>(
    database: Database | SQL | (() => Database) | PostgresOpener | string,
    key: string,
    options?: {
        table?: string | undefined
        schema?: Schema<Stored> | undefined
    },
): Store<Stored> & LogStore {
    const table = options?.table ?? 'abide_store'
    if (!SQL_IDENTIFIER.test(table))
        throw new Error(
            `store.database's table ${JSON.stringify(table)} is not an SQL identifier.`,
        )
    const opener = typeof database === 'string' ? openerOf(database) : database
    const acquire = acquirerOf(opener)
    // 8.25 — made in each database the opener hands back, since a reopened `:memory:` holds none; and
    // at the first `get` or `set` rather than here, so an opener reading `config.get()` is called no sooner
    // than the app would call it.
    let prepared: object | undefined
    const using = <T>(body: (driver: Driver) => Body<T>): T | Promise<T> =>
        chain(acquire(), (driver) =>
            driver.run(
                (function* (): Body<T> {
                    if (driver.root !== prepared) {
                        yield* settingUp(driver, function* () {
                            yield* exec(
                                `CREATE TABLE IF NOT EXISTS ${table} (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires ${driver.dialect.number})`,
                            )
                        })
                        // 8.25 — one made in a transaction goes with it where that rolls back.
                        if (!driver.inTransaction()) prepared = driver.root
                    }
                    return yield* body(driver)
                })(),
            ),
        )
    const schema = options?.schema as Schema<unknown> | undefined
    return {
        get: () =>
            using(function* (driver) {
                const p = driver.dialect.param
                const stored = storeKey(key)
                const row = yield* first<{
                    value: string
                    expires: number | null
                }>(`SELECT value, expires FROM ${table} WHERE key = ${p(1)}`, [
                    stored,
                ])
                if (row === undefined) return undefined
                const value = storedValue(
                    { value: JSON.parse(row.value), expires: row.expires },
                    schema,
                    `${table}[${JSON.stringify(stored)}]`,
                )
                // 8.26 — a row past its deadline is gone, not merely skipped.
                if (value === undefined)
                    yield* run(`DELETE FROM ${table} WHERE key = ${p(1)}`, [
                        stored,
                    ])
                return value as Stored | undefined
            }),
        set: (value, retention) =>
            using(function* (driver) {
                const p = driver.dialect.param
                yield* run(
                    `INSERT INTO ${table} (key, value, expires) VALUES (${p(1)}, ${p(2)}, ${p(3)}) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires = excluded.expires`,
                    [
                        storeKey(key),
                        JSON.stringify(value),
                        expiresAfter(retention.ttl),
                    ],
                )
            }),
        // 58.9, 58.18 — the append face, under the same key.
        ...sqlLog(opener, table, () => storeKey(key)),
    }
}

function openerOf(file: string): () => Database {
    let opened = OPENERS.get(file)
    if (opened === undefined) {
        opened = openDatabase(file)
        OPENERS.set(file, opened)
    }
    return opened
}

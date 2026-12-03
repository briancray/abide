// 47.58-47.77 — THE APP'S POSTGRES DATABASE, opened and migrated on first use, as SQLite's is: the
// same opener, `sql`, `close` and `transaction`, every one answering a promise.
//
// A TRANSACTION IS THE CALLER'S SCOPE. A pool hands each statement any connection it has, so what
// a transaction writes is only its own where every statement inside it runs on its connection: the
// opener keeps the transaction open in the caller's async scope, and its `table`s and `sql` — and the
// opener itself (47.20) — answer from it there, and from the pool everywhere else.
//
// MIGRATIONS ARE COUNTED IN A ROW, `abide_migrations`, where SQLite counts them in `user_version`,
// and run under an advisory lock, so two processes opening at once migrate once.

import { AsyncLocalStorage } from 'node:async_hooks' // bun implements AsyncLocalStorage and has no context-carrying api of its own

import { SQL } from 'bun'

import { DRIVING } from './DRIVING.ts'
import { onStop } from './hooks.ts'
import { isRunning } from './isRunning.ts'
import { postgresDriverOf } from './postgres.ts'
import { type Sql, sqlOver } from './sql.ts'
import type { Driver } from './sqlBody.ts'

/** 47.66 — the table counting the migrations a database has applied. */
const MIGRATIONS = 'abide_migrations'

/** 47.59, 47.65 — what a Postgres URL begins with. */
export const POSTGRES_URL = /^postgres(?:ql)?:\/\//

/** 47.68 — a scratch schema's name, carrying the pid of the process that made it. */
const SCRATCH = /^abide_test_(\d+)_/

/** 47.67 — the scratch schema each test file opens its databases in, keyed by `Bun.main`. */
const SCRATCH_SCHEMAS = new Map<string, string>()

/** 47.68 — whether this process has dropped the scratch schemas of processes no longer running. */
let swept = false

export type PostgresMigration =
    string | ((database: SQL) => void | Promise<void>)

export type PostgresOptions = {
    adapter: 'postgres'
    openNewer?: boolean | undefined
    open?: ((database: SQL) => void | Promise<void>) | undefined
    readonly?: boolean | undefined
    safeIntegers?: boolean | undefined
    // 47.72 — SQLite's alone: Postgres binds no names to read it by.
    strict?: boolean | undefined
}

/** What `database` hands back over Postgres: the opener, its `close`, its `sql` and its `transaction`. */
export type PostgresOpener = (() => Promise<SQL>) & {
    close: (options?: { remove?: boolean | undefined }) => Promise<void>
    sql: Sql<'async'>
    transaction: <T>(body: () => T | Promise<T>) => Promise<T>
}

/** What a call made inside the opener's open or one of its transactions is in. */
type Scope = { sql: SQL; driver: Driver } | 'opening'

export function postgresDatabase(
    url: string | (() => string),
    options: PostgresOptions & {
        migrations?: readonly PostgresMigration[] | undefined
    },
): PostgresOpener {
    if (typeof url === 'string') checked(url)
    const scope = new AsyncLocalStorage<Scope>()
    let opened: Promise<SQL> | undefined
    let pool: SQL | undefined
    // 47.67 — the test file a scratch schema was made for; 47.69 — and the schema and URL last
    // opened, kept past a close for a `remove` after.
    let scratchFor: string | undefined
    let lastScratch: { url: string; schema: string } | undefined
    const close = async (closing?: {
        remove?: boolean | undefined
    }): Promise<void> => {
        const closingPool = pool
        opened = undefined
        pool = undefined
        scratchFor = undefined
        if (closing?.remove === true) {
            // 47.69 — what abide removes is a test's scratch schema, never a database of the app's.
            if (lastScratch === undefined)
                throw new Error(
                    'abide: a Postgres database is removed by no `close` but a test’s, whose scratch schema it drops. RULEBOOK 47.69.',
                )
            const dropping = closingPool ?? new SQL(lastScratch.url)
            await dropping.unsafe(
                `DROP SCHEMA IF EXISTS "${lastScratch.schema}" CASCADE`,
            )
            if (dropping !== closingPool) await dropping.close()
        }
        await closingPool?.close()
    }
    // 47.10 — closed as the app stops, after the teardown it wraps.
    onStop(async (stop) => {
        await stop()
        await close()
    })
    const migrate = async (made: SQL): Promise<void> => {
        const migrations = options.migrations ?? []
        // 47.18 — a database that is current is not written as it opens.
        const counted = await made
            .unsafe(
                `SELECT version FROM ${MIGRATIONS} WHERE to_regclass('${MIGRATIONS}') IS NOT NULL`,
            )
            .catch(() => [])
        const applied = Number(counted[0]?.version ?? 0)
        if (applied === migrations.length) return
        if (applied > migrations.length) {
            if (options.openNewer === true) return
            throw newer(applied, migrations.length)
        }
        await made.begin(async (transaction) => {
            // 47.66 — one process migrates at a time; the next reads the count the first left.
            await transaction.unsafe(
                `SELECT pg_advisory_xact_lock(hashtext('${MIGRATIONS}'))`,
            )
            await transaction.unsafe(
                `CREATE TABLE IF NOT EXISTS ${MIGRATIONS} (version INTEGER NOT NULL)`,
            )
            const [row] = await transaction.unsafe(
                `SELECT version FROM ${MIGRATIONS}`,
            )
            if (row === undefined)
                await transaction.unsafe(
                    `INSERT INTO ${MIGRATIONS} (version) VALUES (0)`,
                )
            const start = Number(row?.version ?? 0)
            if (start > migrations.length) {
                if (options.openNewer === true) return
                throw newer(start, migrations.length)
            }
            let running = start
            // 47.20 — the opener called from a migration answers the transaction it runs in.
            const migrating: Scope = {
                sql: transaction,
                driver: postgresDriverOf(transaction, made, true),
            }
            try {
                await scope.run(migrating, async () => {
                    for (; running < migrations.length; running += 1) {
                        const migration = migrations[running]
                        if (typeof migration === 'string')
                            await transaction.unsafe(migration)
                        else await migration?.(transaction)
                    }
                })
            } catch (error) {
                // 47.7 — the transaction rolls back, and the count stays where it was.
                throw new Error(
                    `abide: database ${described(url)}'s migration ${running + 1} threw, and the database stays at migration ${start}. RULEBOOK 47.7.`,
                    { cause: error },
                )
            }
            await transaction.unsafe(
                `UPDATE ${MIGRATIONS} SET version = ${migrations.length}`,
            )
        })
    }
    const open = async (): Promise<SQL> => {
        // 47.12 — the function is called at each open; 47.21 — and the opener refused inside it.
        const resolved = checked(
            typeof url === 'string' ? url : scope.run('opening', url),
        )
        const scratch =
            process.env.NODE_ENV === 'test' ? scratchSchema() : undefined
        const connection: Record<string, string> = {}
        if (scratch !== undefined) connection.search_path = scratch
        // 47.70, 47.71.
        if (options.readonly === true)
            connection.default_transaction_read_only = 'on'
        const made = new SQL(resolved, {
            connection,
            bigint: options.safeIntegers === true,
        } as never)
        try {
            if (scratch !== undefined) {
                await sweep(made)
                await made.unsafe(`CREATE SCHEMA IF NOT EXISTS "${scratch}"`)
                lastScratch = { url: resolved, schema: scratch }
            }
            // 47.15 — after the connection is made, before the migrations.
            if (options.open !== undefined) {
                const hook = options.open
                await scope.run('opening', () => hook(made))
            }
            await migrate(made)
        } catch (error) {
            await made.close()
            throw error
        }
        pool = made
        scratchFor = scratch === undefined ? undefined : Bun.main
        return made
    }
    // 47.1, 47.11 — opened once, and opened again after a close or an open that threw.
    const opener = (): Promise<SQL> => {
        const within = scope.getStore()
        if (within === 'opening') throw opening()
        if (within !== undefined) return Promise.resolve(within.sql)
        // 47.67 — another test file's scratch schema is not this one's.
        if (scratchFor !== undefined && scratchFor !== Bun.main) void close()
        opened ??= open().catch((error: unknown) => {
            opened = undefined
            throw error
        })
        return opened
    }
    const driving = (): Driver | Promise<Driver> => {
        const within = scope.getStore()
        if (within === 'opening') throw opening()
        if (within !== undefined) return within.driver
        return opener().then((made) => postgresDriverOf(made))
    }
    // 47.60, 47.62, 47.63 — the body's statements on one connection, committed where it returns and rolled back
    // where it throws; inside another, a savepoint.
    const transaction = async <T>(body: () => T | Promise<T>): Promise<T> => {
        const within = scope.getStore()
        if (within === 'opening') throw opening()
        if (within !== undefined)
            return (await (
                within.sql as unknown as {
                    savepoint: (
                        run: (savepoint: SQL) => Promise<T>,
                    ) => Promise<T>
                }
            ).savepoint((savepoint) =>
                scope.run(
                    {
                        sql: savepoint,
                        driver: postgresDriverOf(
                            savepoint,
                            within.driver.root as SQL,
                            true,
                        ),
                    },
                    async () => await body(),
                ),
            )) as T
        const made = await opener()
        return (await made.begin((begun) =>
            scope.run(
                { sql: begun, driver: postgresDriverOf(begun, made, true) },
                async () => await body(),
            ),
        )) as T
    }
    return Object.assign(opener, {
        close,
        sql: sqlOver(driving) as Sql<'async'>,
        transaction,
        [DRIVING]: driving,
    })
}

/** 47.65 — a Postgres URL, or a refusal naming what was given. */
function checked(url: unknown): string {
    if (typeof url !== 'string' || !POSTGRES_URL.test(url))
        throw new Error(
            `abide: database ${typeof url === 'string' ? 'given' : Bun.inspect(url)} with adapter 'postgres' is not a postgres:// URL. RULEBOOK 47.65.`,
        )
    return url
}

/** The database as an error names it: never its URL, which can carry a password. */
function described(url: string | (() => string)): string {
    return typeof url === 'string' ? new URL(url).pathname.slice(1) : 'postgres'
}

function newer(applied: number, declared: number): Error {
    return new Error(
        `abide: a Postgres database is at migration ${applied}, past the ${declared} this build declares. RULEBOOK 47.9.`,
    )
}

function opening(): Error {
    return new Error(
        'abide: a database opener was called while it opens, outside a migration — from its file function or its open hook. RULEBOOK 47.21.',
    )
}

/** 47.67 — the running test file's scratch schema, named once per file. */
function scratchSchema(): string {
    let schema = SCRATCH_SCHEMAS.get(Bun.main)
    if (schema === undefined) {
        schema = `abide_test_${process.pid}_${crypto.randomUUID().replaceAll('-', '')}`
        SCRATCH_SCHEMAS.set(Bun.main, schema)
    }
    return schema
}

/** 47.68 — the scratch schemas of processes on this machine no longer running, dropped once. */
async function sweep(made: SQL): Promise<void> {
    if (swept) return
    swept = true
    const schemas = await made.unsafe(
        "SELECT nspname AS name FROM pg_namespace WHERE nspname LIKE 'abide\\_test\\_%'",
    )
    for (const { name } of schemas as { name: string }[]) {
        const pid = SCRATCH.exec(name)?.[1]
        if (pid !== undefined && !isRunning(Number(pid)))
            await made.unsafe(`DROP SCHEMA IF EXISTS "${name}" CASCADE`)
    }
}

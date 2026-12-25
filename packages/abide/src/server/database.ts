import { Database, type DatabaseOptions } from 'bun:sqlite'
import { mkdirSync, readdirSync, rmSync } from 'node:fs' // bun exposes no directory creation or listing, nor synchronous removal, of its own
import { dirname, resolve } from 'node:path' // bun exposes no path resolution of its own

import { withoutTrailingSlash } from '#shared/withoutTrailingSlash.ts'
import { THREAD_CONTEXT } from '#shared/worker/THREAD_CONTEXT.ts'

import { config, derived } from './config.ts'
import { onStop } from './hooks.ts'
import { isRunning } from './isRunning.ts'
import type { TablesOf, Typed } from './MigratedTables.ts'
import { type Sql, sqlOver } from './sql.ts'

/** 47.2, 47.3 — a name, opened as `<name>.sqlite`. A string neither a name nor a path is refused. */
const NAME = /^[\w-]+$/

/** 47.3 — a path: anything holding a `/` or a `.`, so `todos.sqlite` is the file it says. */
const PATH = /[/.]/

const IN_MEMORY = ':memory:'

const BUSY_TIMEOUT = 5000

/** 47.44 — the rows an `ANALYZE` samples per index, SQLite's own bound for `PRAGMA optimize`. */
const ANALYSIS_LIMIT = 400

/** 47.17 — what SQLite keeps beside a WAL file, removed with it. */
const BESIDE = ['', '-wal', '-shm']

type Migration = string | ((database: Database) => void)

// `bun:sqlite`'s own three, spelled here so each says what it does to the opener (47.14).
type Options = {
    /** 47.14 — opens the `Database` with bun's `strict`: bindings are named without their `$`, `:` or `@`, and a missing one throws. */
    strict?: DatabaseOptions['strict'] | undefined
    /** 47.14 — opens the `Database` read-only. */
    readonly?: DatabaseOptions['readonly'] | undefined
    /** 47.14 — reads integers past `Number.MAX_SAFE_INTEGER` as `bigint` rather than losing precision. */
    safeIntegers?: DatabaseOptions['safeIntegers'] | undefined
    /** 47.13 — opens a file migrated past this build's migrations rather than refusing it. */
    openNewer?: boolean | undefined
    /** 47.15 — called with the `Database` at each open, after the pragmas and the migrations. */
    open?: ((database: Database) => void) | undefined
}

/**
 * 47.4 — the scratch directory each test file opens its databases under, keyed by `Bun.main`: `bun
 * test` without `--isolate` runs every file in one module registry, and `Bun.main` is the file running.
 */
const SCRATCH_DIRECTORIES = new Map<string, string>()

/**
 * 55.16 — the scratch directory of the test file whose call started this thread, which is not the
 * thread's own `Bun.main`.
 */
let handedScratch: string | undefined
THREAD_CONTEXT.set('scratch', {
    send: () =>
        process.env.NODE_ENV === 'test' ? scratchDirectory() : undefined,
    receive(value) {
        handedScratch = value as string | undefined
    },
})

/** 47.19 — a scratch directory's name, carrying the pid of the process that made it. */
const SCRATCH = /^abide-test-(\d+)-/

/**
 * The opener of the app's SQLite database `file`: the first call opens and migrates it, and every
 * call after hands back the same `bun:sqlite` `Database`, until `close` or the app's stop closes it.
 *
 * `file` is a name (`'todos'` is `todos.sqlite` in `ABIDE_DATA_DIR`), a path holding a `/` or a `.`
 * (relative to the working directory), or `':memory:'` — or a function returning one, called as the
 * file opens so it can read `config.get()`.
 *
 * 47.6 — `PRAGMA user_version` counts the migrations a file has applied, so each runs once, in
 * order, however many times the app boots. A function migration is for what SQL cannot say alone:
 * a backfill computed in JavaScript, or the rows a first boot seeds — and the opener called from
 * inside one hands back the `Database` it migrates (47.20), so a seed can call the app's own
 * helpers. `open` runs at every open, for what a connection holds rather than the file: a pragma
 * like `synchronous`.
 */
export function database<
    const Migrations extends readonly Migration[] = readonly Migration[],
>(
    file: string | (() => string),
    options?: Options & {
        /** 47.6 — the migrations, in order: SQL, or a function handed the `Database`; each runs once. */
        migrations?: Migrations | undefined
    },
): Opener & TypedBy<TablesOf<Migrations>> {
    if (typeof file === 'string') checked(file)
    let opened: Database | undefined
    // 47.17 — the file the opener last opened, kept past a close: 47.10's leaves it to a `remove` after.
    let lastOpened: string | undefined
    // 47.4 — the test file a scratch database was opened for.
    let scratchFor: string | undefined
    // 47.16, 47.17.
    const close = (closing?: { remove?: boolean | undefined }): void => {
        // 47.44 — what this connection's queries taught the planner, kept for the next open.
        if (opened !== undefined && options?.readonly !== true)
            try {
                optimize(opened, false)
            } catch {}
        opened?.close()
        opened = undefined
        if (
            closing?.remove === true &&
            lastOpened !== undefined &&
            lastOpened !== IN_MEMORY
        )
            for (const suffix of BESIDE)
                rmSync(`${lastOpened}${suffix}`, { force: true })
    }
    // 47.10, 47.11 — CLOSED AS THE APP STOPS, after the teardown it wraps, and opened again by the next
    // call.
    onStop(async (stop) => {
        await stop()
        close()
    })
    // 47.20, 47.21 — a call made while the opener opens: `migrating` is the `Database` a migration
    // running now migrates, and any other such call, from `file` or `open`, cannot be served — opening
    // again would run the same migrations on a second connection, which recurses or waits out the busy
    // timeout on the first one's write lock.
    let opening = false
    let migrating: Database | undefined
    // 47.11 — an open that threw caches nothing, so the next call tries again.
    const opener = (): Database => {
        if (migrating !== undefined) return migrating
        if (opening)
            throw new Error(
                'abide: a database opener was called while it opens, outside a migration — from its file function or its open hook. RULEBOOK 47.21.',
            )
        if (scratchFor !== undefined && scratchFor !== Bun.main) close()
        if (opened === undefined) {
            const scratch = process.env.NODE_ENV === 'test'
            opening = true
            try {
                // 47.12 — the function is called per open, 47.4's scratch included.
                const named = checked(typeof file === 'string' ? file : file())
                opened = open(named, scratch, options, (db) => {
                    migrating = db
                })
                lastOpened = opened.filename
            } finally {
                opening = false
                migrating = undefined
            }
            scratchFor = scratch ? Bun.main : undefined
        }
        return opened
    }
    return Object.assign(opener, {
        close,
        sql: sqlOver(opener),
    }) as Opener & TypedBy<TablesOf<Migrations>>
}

/** What `database` hands back: the opener, its `close` and its `sql`. */
type Opener = (() => Database) & {
    close: (options?: {
        /** 47.17 — whether the file it last opened is deleted, with its `-wal` and `-shm`. */
        remove?: boolean | undefined
    }) => void
    sql: Sql
}

/** 47.45 — an opener carries the tables its migrations leave, where the checker read any. */
type TypedBy<Found> = keyof Found extends never ? unknown : Typed<Found>

function checked(file: unknown): string {
    // 47.3 — a file function's `undefined` would pass `NAME` as its text, and open `undefined.sqlite`.
    if (typeof file !== 'string')
        throw new Error(
            `abide: database ${Bun.inspect(file)} is not a string, so names no file. RULEBOOK 47.3.`,
        )
    if (file !== IN_MEMORY && !PATH.test(file) && !NAME.test(file))
        throw new Error(
            `abide: database ${JSON.stringify(file)} is not a file name. RULEBOOK 47.3.`,
        )
    return file
}

function open(
    file: string,
    scratch: boolean,
    options:
        | (Options & { migrations?: readonly Migration[] | undefined })
        | undefined,
    migrationsBegin: (db: Database) => void,
): Database {
    const migrations = options?.migrations ?? []
    const readonly = options?.readonly === true
    // 47.14 — bun refuses `create` beside `readonly`.
    const db = new Database(pathOf(file, scratch), {
        create: !readonly,
        readonly,
        safeIntegers: options?.safeIntegers === true,
        strict: options?.strict === true,
    })
    try {
        // 47.5 — `synchronous = NORMAL` is WAL's own safe setting: a commit is durable at the next
        // checkpoint rather than each one waiting on its fsync, and the file is never corrupted.
        db.run('PRAGMA journal_mode = WAL')
        db.run('PRAGMA synchronous = NORMAL')
        db.run('PRAGMA foreign_keys = ON')
        db.run(`PRAGMA busy_timeout = ${BUSY_TIMEOUT}`)
        // 47.15.
        options?.open?.(db)
        // `safeIntegers` reads it as a bigint.
        const applied = Number(
            (
                db.query('PRAGMA user_version').get() as {
                    user_version: number | bigint
                }
            ).user_version,
        )
        // 47.9 — A NEWER BUILD MIGRATED THIS FILE, and this one cannot say what its schema is.
        if (applied > migrations.length) {
            // 47.13 — unless the app said it reads one, and then the file is left as it is.
            if (options?.openNewer === true) return db
            throw new Error(
                `abide: database ${JSON.stringify(file)} is at migration ${applied}, past the ${migrations.length} this build declares. RULEBOOK 47.9.`,
            )
        }
        // 47.18 — a file that is current is not written, so a `readonly` one opens.
        if (applied === migrations.length) return db
        // 47.7 — ONE TRANSACTION, so a throw leaves the file at the version it opened at.
        let running = applied
        migrationsBegin(db)
        // 47.43 — FOREIGN KEYS ARE CHECKED ONCE, AT THE END. A migration rebuilding a table — made anew,
        // copied, the old one dropped and the new renamed — would otherwise cascade the drop into every
        // table referencing it. The pragma is a no-op inside a transaction, so it is set around it.
        db.run('PRAGMA foreign_keys = OFF')
        try {
            db.transaction(() => {
                for (; running < migrations.length; running += 1) {
                    const migration = migrations[running]
                    if (typeof migration === 'string') db.run(migration)
                    else migration?.(db)
                }
                const broken = db.query('PRAGMA foreign_key_check').all() as {
                    table: string
                    parent: string
                }[]
                const first = broken[0]
                if (first !== undefined)
                    throw new Error(
                        `${broken.length} row(s) reference rows that are not there, the first in ${first.table} referencing ${first.parent}. RULEBOOK 47.43.`,
                    )
                db.run(`PRAGMA user_version = ${migrations.length}`)
            })()
        } catch (error) {
            throw new Error(
                `abide: database ${JSON.stringify(file)}'s migration ${running + 1} threw, and the database stays at migration ${applied}. RULEBOOK 47.7.`,
                { cause: error },
            )
        } finally {
            db.run('PRAGMA foreign_keys = ON')
        }
        // 47.44 — the query planner's statistics brought up to date after a migration changed the schema.
        // A file already current is not written as it opens (47.18), so its statistics wait for the `close`.
        optimize(db, true)
        return db
    } catch (error) {
        db.close()
        throw error
    }
}

/**
 * 47.44, 47.58 — `PRAGMA optimize`'s own `ANALYZE`s, read off its debug bit and run bounded, save
 * those of a virtual table's shadow tables: FTS5's `_data` analysed at its two bookkeeping rows made
 * each insert dearer as the index grew, and the estimate outlives a later delete of its row.
 * `everyTable` is `0x10000`, every table rather than those this connection queried.
 */
function optimize(db: Database, everyTable: boolean): void {
    const planned = db
        .query(`PRAGMA optimize = ${everyTable ? '0x10003' : '0xffff'}`)
        .all() as { optimize: string }[]
    if (planned.length === 0) return
    const shadows = new Set<string>()
    for (const table of db.query('PRAGMA table_list').all() as {
        schema: string
        name: string
        type: string
    }[])
        if (table.type === 'shadow')
            shadows.add(`ANALYZE ${quoted(table.schema)}.${quoted(table.name)}`)
    const limit = Number(
        (
            db.query('PRAGMA analysis_limit').get() as {
                analysis_limit: number | bigint
            }
        ).analysis_limit,
    )
    if (limit === 0) db.run(`PRAGMA analysis_limit = ${ANALYSIS_LIMIT}`)
    try {
        for (const { optimize: statement } of planned)
            if (!shadows.has(statement)) db.run(statement)
    } finally {
        if (limit === 0) db.run('PRAGMA analysis_limit = 0')
    }
}

function quoted(identifier: string): string {
    return `"${identifier.replaceAll('"', '""')}"`
}

/**
 * 47.2, 47.3 — a name's file under `ABIDE_DATA_DIR`, a path from the working directory, or memory; and
 * 47.4 — under `bun test`, that path inside the running test file's scratch directory.
 */
function pathOf(file: string, scratch: boolean): string {
    if (file === IN_MEMORY) return file
    const named = PATH.test(file)
        ? resolve(file)
        : `${String(config.peek()?.ABIDE_DATA_DIR ?? derived().ABIDE_DATA_DIR)}/${file}.sqlite`
    const path = scratch ? `${scratchDirectory()}${named}` : named
    mkdirSync(dirname(path), { recursive: true })
    return path
}

function scratchDirectory(): string {
    if (handedScratch !== undefined) return handedScratch
    let directory = SCRATCH_DIRECTORIES.get(Bun.main)
    if (directory === undefined) {
        const temporary = withoutTrailingSlash(Bun.env.TMPDIR ?? '/tmp')
        // 47.19 — `bun test` runs no `exit` listener, so what a finished process left is removed by
        // the next one to make a scratch directory.
        if (SCRATCH_DIRECTORIES.size === 0)
            for (const name of readdirSync(temporary)) {
                const pid = SCRATCH.exec(name)?.[1]
                if (pid !== undefined && !isRunning(Number(pid)))
                    rmSync(`${temporary}/${name}`, {
                        recursive: true,
                        force: true,
                    })
            }
        directory = `${temporary}/abide-test-${process.pid}-${crypto.randomUUID()}`
        SCRATCH_DIRECTORIES.set(Bun.main, directory)
    }
    return directory
}

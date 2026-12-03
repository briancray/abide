// 47.22-47.28 — A TABLE AS A STREAM PAIR: its changes read out, and rows written in.
//
// THE CHANGES ARE CAPTURED IN THE WRITER'S TRANSACTION. Triggers on the table append each insert,
// update and delete to `abide_table_log` as part of the statement that made it, so whoever wrote the
// row — this pair, an ORM, raw SQL, another process, a foreign key's cascade — a committed write is
// one change and a rolled back one is none. The log is a ledger's (58.9): the triggers append to it,
// `readable` is a ledger read of it, and the one poll every log in SQLite is watched by (58.18) is
// how a commit another connection makes is heard.
//
// A TABLE IS DESCRIBED BY ITS DATABASE (47.37): its columns, the type each declares and its primary
// key are read from the file once per connection, so the key a write upserts by is the table's own and
// a `BOOLEAN` or `JSON` column is read and written as one, with nothing said in code.
//
// A WRITE IS BUFFERED AND COMMITTED IN BATCHES: rows written in one turn of the event loop are one
// transaction, so a stream written as fast as it reads pays one commit per batch, not per row.

import type { Database } from 'bun:sqlite'

import type { SQL } from 'bun'

import { isPlainData } from '#shared/isPlainData.ts'
import {
    anotherLog,
    type Ledger,
    ledger,
    type Logged as Entry,
} from '#shared/ledger.ts'
import { namedLogger } from '#shared/log.ts'
import type { Match } from '#shared/Match.ts'
import { SOURCE_KIND } from '#shared/SOURCE_KIND.ts'

import { bindList, listText } from './boundList.ts'
import {
    codecOf,
    type CodedColumn,
    type ColumnCodec,
    decodeRows,
    encoded,
} from './columnCodec.ts'
import { COMPARISONS } from './COMPARISONS.ts'
import {
    type MatchColumns,
    matchDocument,
    matchGate,
    scalarsOf,
} from './matchGate.ts'
import type { Typed, Untyped } from './MigratedTables.ts'
import { outside } from './outside.ts'
import type { PostgresOpener } from './postgresDatabase.ts'
import { ranAsSpan, rowCount } from './ranAsSpan.ts'
import { SQL_IDENTIFIER } from './SQL_IDENTIFIER.ts'
import {
    acquirerOf,
    all,
    type Answer,
    type Answered,
    type Body,
    chain,
    type Dialect,
    type Driver,
    exec,
    first,
    type Handle,
    run,
    transaction,
} from './sqlBody.ts'
import {
    lastSql,
    locked,
    logTables,
    type SqliteLog,
    sqliteLog,
} from './stores/sqliteLog.ts'

const WATCH_LOG = namedLogger('abide:table')

/** 47.23 — the tables a table's change log is kept in: `abide_table_log` and those beside it. */
const CHANGE_LOG = 'abide_table'

/** 47.28 — the changes kept per table once every look has passed them. */
const CHANGES_KEPT = 10_000

/** The largest batch one transaction commits. */
const BATCH = 512

/** One change to a row: what it is now, and what it was. */
export type Change<Row> = {
    op: 'insert' | 'update' | 'delete'
    row: Row | undefined
    previous: Row | undefined
}

export type { ColumnMatch, Match } from '#shared/Match.ts'

/**
 * A table of the app's database: its rows read by calling it, rows written by key, its changes read
 * out and rows streamed in.
 */
export type Table<
    Row,
    Written = Row,
    Inserted = Written,
    Mode extends Answer = 'sync',
> = ((match?: Match<Row>) => Answered<Mode, Row[]>) & {
    /** 47.49 — rows inserted, their key assigned where the database assigns it, answered as stored. */
    insert(rows: Inserted | readonly Inserted[]): Answered<Mode, Row[]>
    /** 47.30 — rows upserted by key: inserted, or replacing the row with their key. */
    upsert(rows: Written | readonly Written[]): Answered<Mode, void>
    /** 47.30 — the columns each row names written onto the row with its key; the rest are left. */
    update(rows: Partial<Row> | readonly Partial<Row>[]): Answered<Mode, void>
    /** 47.30 — the rows `match` names deleted, and how many there were. */
    delete(match: Match<Row>): Answered<Mode, number>
    readonly readable: ReadableStream<Change<Row>>
    readonly writable: WritableStream<Written>
    /**
     * 47.51 — this same table, the columns `Narrow` names typed as it says: a JSON column's value, or
     * a text column's union. The checker's alone; nothing changes at run time.
     */
    as<
        Narrow extends {
            [Column in keyof Narrow]: Column extends keyof Row
                ? Row[Column]
                : never
        },
    >(): Table<
        Narrowed<Row, Narrow>,
        Narrowed<Written, Narrow>,
        Narrowed<Inserted, Narrow>,
        Mode
    >
}

/** `Shape` with the columns `Narrow` names typed as `Narrow` types them, optional where they were. */
type Narrowed<Shape, Narrow> = {
    [Column in keyof Shape]: Column extends keyof Narrow
        ? Narrow[Column]
        : Shape[Column]
}

/** What a `table` is told beyond its name: the key it writes by, and the columns its changes carry. */
type TableOptions<Row> = {
    key?: (keyof Row & string) | undefined
    logged?: readonly (keyof Row & string)[] | undefined
}

/** 47.45 — the row a typed opener's table reads, and the row it writes. */
type RowIn<Found, Name extends keyof Found> = Found[Name] extends {
    row: infer Row extends Record<string, unknown>
}
    ? Row
    : never
type WrittenIn<Found, Name extends keyof Found> = Found[Name] extends {
    written: infer Written
}
    ? Written
    : never
type InsertedIn<Found, Name extends keyof Found> = Found[Name] extends {
    inserted: infer Inserted
}
    ? Inserted
    : never

/** 47.46 — a row given by its caller, written: a column that may hold `null` may be left out. */
type WrittenAs<Row> = {
    [
        Column in keyof Row as null extends Row[Column] ? never : Column
    ]: Row[Column]
} & {
    [
        Column in keyof Row as null extends Row[Column] ? Column : never
    ]?: Row[Column]
}

/**
 * A table of `database`: called, its rows, or those `match` names (47.32), a plain read that follows
 * nothing (47.48); `readable` its changes from the moment it is first read, `writable` the rows to
 * upsert by its key (47.22-47.28). A change refreshes the `GET` of an `rpc` over it (47.26).
 */
export function table<Row extends Record<string, unknown> = never>(
    database: SQL | PostgresOpener,
    name: [Row] extends [never] ? never : string,
    options?: NoInfer<TableOptions<Row>>,
): Table<Row, WrittenAs<Row>, WrittenAs<Row>, 'async'>
export function table(
    database: SQL | (PostgresOpener & Untyped),
    name: string,
    options?: TableOptions<Record<string, unknown>>,
): Table<
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>,
    'async'
>
export function table<Found, Name extends keyof Found & string>(
    database: PostgresOpener & Typed<Found>,
    name: Name,
    options?: NoInfer<TableOptions<RowIn<Found, Name>>>,
): Table<
    RowIn<Found, Name>,
    WrittenIn<Found, Name>,
    InsertedIn<Found, Name>,
    'async'
>
export function table<Row extends Record<string, unknown> = never>(
    database: Database | (() => Database),
    name: [Row] extends [never] ? never : string,
    // Never inferred from: `logged` naming columns would otherwise make up a row to type the table by.
    options?: NoInfer<TableOptions<Row>>,
): Table<Row, WrittenAs<Row>>
export function table(
    database: Database | ((() => Database) & Untyped),
    name: string,
    options?: TableOptions<Record<string, unknown>>,
): Table<Record<string, unknown>>
export function table<Found, Name extends keyof Found & string>(
    database: (() => Database) & Typed<Found>,
    name: Name,
    options?: NoInfer<TableOptions<RowIn<Found, Name>>>,
): Table<RowIn<Found, Name>, WrittenIn<Found, Name>, InsertedIn<Found, Name>>
export function table<Row extends Record<string, unknown>>(
    database: Handle | (() => Handle | Promise<Handle>),
    name: string,
    options?: TableOptions<Row>,
): Table<Row, Row, Row, Answer> {
    if (!SQL_IDENTIFIER.test(name))
        throw new Error(
            `abide: table ${JSON.stringify(name)} is not an SQL identifier.`,
        )
    const key = options?.key
    if (key !== undefined && !SQL_IDENTIFIER.test(key))
        throw new Error(
            `abide: table ${name}'s key ${JSON.stringify(key)} is not an SQL identifier.`,
        )
    logging(name, options?.logged)
    const acquire = acquirerOf(database)
    // 47.36 — nothing is opened here: the database, its change log and the table's watch wait for the
    // table's first use, so a module declaring tables can be imported without a file.
    const connection = preparedConnection(acquire, name, key)
    let readable:
        | { stream: ReadableStream<Change<Row>>; ended: () => boolean }
        | undefined
    let writable: WritableStream<Row> | undefined
    // 47.35 — READ ON THE CONNECTION AS IT IS: a database refusing the change log is still read.
    const read = selects<Row>(name)
    const writes = rowWrites<Row>(name, key)
    // 47.26, 47.31 — a write made here is heard at once: the table's `rpc` is refreshed now, and
    // the watch's next look does not hear it again. 47.41 — save inside a transaction, whose commit
    // the watch's next look hears, and whose rollback it never does.
    const wrote = <T>(
        driver: Driver,
        count: number,
        answer: T,
    ): T | Promise<T> => {
        if (count === 0) return answer
        const watch = watchOf(database, connection, name)
        if (watch.broken) changed(watch)
        else if (!driver.inTransaction())
            return chain(watch.log.look(), () => answer)
        return answer
    }
    // 47.77 — a write outside a transaction waits for where the watch and each `readable` begin, so they hear
    // it; one inside a transaction does not — it is no one's to hear until it commits, and waiting
    // while it holds its connection could take the last one the read is waiting for.
    const waited = (driver: Driver): Promise<unknown> | undefined =>
        driver.inTransaction()
            ? undefined
            : settled(watchOf(database, connection, name))
    const written = (
        rows: readonly Partial<Row>[],
        mode: Mode,
    ): Row[] | Promise<Row[]> =>
        chain(connection(), (driver) =>
            chain(waited(driver), () =>
                chain(described(driver, name), (description) => {
                    // 47.30 — every row's key checked before any is written.
                    if (mode !== 'insert') {
                        const columns = keyColumns(description, key)
                        for (const row of rows)
                            for (const column of columns)
                                keyOf(name, column, row)
                    }
                    return chain(
                        writes.write(driver, description, rows, mode),
                        (stored) => wrote(driver, rows.length, stored),
                    )
                }),
            ),
        )
    const upsert = (rows: Row | readonly Row[]): void | Promise<void> =>
        chain(written(listOf(rows), 'upsert'), () => undefined)
    const update = (
        rows: Partial<Row> | readonly Partial<Row>[],
    ): void | Promise<void> =>
        chain(written(listOf(rows), 'update'), () => undefined)
    const insert = (rows: Row | readonly Row[]): Row[] | Promise<Row[]> =>
        written(listOf(rows), 'insert')
    const remove = (match: Match<Row>): number | Promise<number> => {
        if (
            match === undefined ||
            match === null ||
            Object.keys(match).length === 0
        )
            throw new Error(
                `abide: a delete from table ${name} names no column, which would delete every row. RULEBOOK 47.30.`,
            )
        return chain(connection(), (driver) =>
            chain(waited(driver), () =>
                chain(read.remove(driver, match), (count) =>
                    wrote(driver, count, count),
                ),
            ),
        )
    }
    // 47.48 — the run a call is made in does not follow the table. 47.28 — the call still begins the
    // watch, which keeps the change log short for a table written only by statements of the app's own.
    const called = (match?: Match<Row>): Row[] | Promise<Row[]> =>
        chain(acquire(), (driver) =>
            chain(read.rows(driver, match), (rows) => {
                watchOf(database, connection, name)
                return rows
            }),
        )
    return Object.defineProperties(called, {
        // 16.117 — read by `rpc` for its face; 47.26 — and the one follower of the table's changes,
        // added by its `rpc`'s read at each run, so a watch the app's stop ended is begun again.
        [SOURCE_KIND]: {
            value: {
                kind: 'table',
                name,
                follow: (heard: () => void): void => {
                    watchOf(database, connection, name).followers.add(heard)
                },
                // 16.125 — its match typed by its columns, on the connection as it is (47.35).
                args: matchGate(() =>
                    chain(acquire(), (driver) =>
                        chain(
                            described(driver, name),
                            (description) => description.match,
                        ),
                    ),
                ),
            },
        },
        insert: { value: insert },
        upsert: { value: upsert },
        update: { value: update },
        delete: { value: remove },
        // 47.22 — reached, the table is prepared, and a table the database does not hold throws here.
        readable: {
            get() {
                const reached = connection()
                if (reached instanceof Promise) reached.catch(() => {})
                // 47.24 — one stream while it runs; one cancelled or errored is followed by a new one.
                if (readable === undefined || readable.ended())
                    readable = changesOf<Row>(
                        watchOf(database, connection, name),
                        () => outside(connection),
                        name,
                    )
                return readable.stream
            },
        },
        as: { value: () => called },
        writable: {
            get() {
                const reached = connection()
                if (reached instanceof Promise) reached.catch(() => {})
                writable ??= upserts<Row>(upsert)
                return writable
            },
        },
    }) as unknown as Table<Row, Row, Row, Answer>
}

/**
 * 47.37 — a table as its database describes it: its columns, the codec each declared type names, and
 * its primary key's columns in key order.
 */
type Description = {
    columns: Set<string>
    coded: CodedColumn[]
    codecs: Map<string, ColumnCodec>
    primaryKey: string[]
    /** 16.125 — what each column's match is read off a query as. */
    match: MatchColumns
}

/** 47.37 — each database's tables, described the first time each is reached through it. */
const DESCRIBED = new WeakMap<object, Map<string, Description>>()

/** 47.37 — `name` as `driver`'s database holds it: at once where it has been described already. */
function described(
    driver: Driver,
    name: string,
): Description | Promise<Description> {
    return (
        DESCRIBED.get(driver)?.get(name) ?? driver.run(describe(driver, name))
    )
}

/** 47.37 — `name` as `driver`'s database holds it; 47.22 — a table it does not hold is refused. */
function* describe(driver: Driver, name: string): Body<Description> {
    let tables = DESCRIBED.get(driver.root)
    if (tables === undefined) {
        tables = new Map()
        DESCRIBED.set(driver.root, tables)
    }
    const standing = tables.get(name)
    if (standing !== undefined) return standing
    const found = yield* all<{ name: string; type: string; pk: number }>(
        driver.dialect.columns(name),
    )
    if (found.length === 0)
        throw new Error(
            `abide: table ${name} is not in the database. RULEBOOK 47.22.`,
        )
    const description: Description = {
        columns: new Set(),
        coded: [],
        codecs: new Map(),
        primaryKey: [],
        match: {
            scalars: new Map(),
            document: { type: 'object', properties: {} },
        },
    }
    const keyed: { column: string; at: number }[] = []
    for (const column of found) {
        if (!SQL_IDENTIFIER.test(column.name)) continue
        description.columns.add(column.name)
        const codec = codecOf(column.type)
        if (codec !== undefined) {
            description.coded.push({ column: column.name, codec })
            description.codecs.set(column.name, codec)
        }
        const scalars = scalarsOf(column.type, codec)
        description.match.scalars.set(column.name, scalars)
        description.match.document.properties[column.name] =
            matchDocument(scalars)
        if (column.pk > 0) keyed.push({ column: column.name, at: column.pk })
    }
    keyed.sort((one, other) => one.at - other.at)
    for (const { column } of keyed) description.primaryKey.push(column)
    tables.set(name, description)
    return description
}

/**
 * 47.27 — the columns a write names its row by: `key` where given, the table's primary key where it
 * declares one, and `id` where it declares none.
 */
function keyColumns(
    description: Description,
    key: string | undefined,
): string[] {
    if (key !== undefined) return [key]
    return description.primaryKey.length > 0 ? description.primaryKey : ['id']
}

/**
 * 47.40 — per table name, the columns its changes carry: the union of every `logged` asked for in this
 * process, or `undefined` once any `table` of it asked for every column.
 */
const LOGGED = new Map<string, Set<string> | undefined>()

/** How many times `LOGGED` has changed, so triggers made before the last change are made again. */
let loggedTurn = 0

function logging(name: string, logged: readonly string[] | undefined): void {
    loggedTurn += 1
    if (logged === undefined) {
        LOGGED.set(name, undefined)
        return
    }
    for (const column of logged)
        if (!SQL_IDENTIFIER.test(column))
            throw new Error(
                `abide: table ${name}'s logged column ${JSON.stringify(column)} is not an SQL identifier.`,
            )
    if (LOGGED.has(name) && LOGGED.get(name) === undefined) return
    let columns = LOGGED.get(name)
    if (columns === undefined) {
        columns = new Set()
        LOGGED.set(name, columns)
    }
    for (const column of logged) columns.add(column)
}

/** `acquire`'s driver, with `name`'s change log and triggers made on its database (47.23). */
function preparedConnection(
    acquire: () => Driver | Promise<Driver>,
    name: string,
    key: string | undefined,
): () => Driver | Promise<Driver> {
    return () =>
        chain(acquire(), (driver) =>
            PREPARED.get(driver.root)?.get(name)?.turn === loggedTurn
                ? driver
                : chain(driver.run(prepare(driver, name, key)), () => driver),
        )
}

/**
 * 47.32, 47.33 — the rows of `name`, or those every column `match` names matches: one statement per
 * shape of match — its columns, the slots of each list and the comparisons named — each column
 * checked against the table's own; and 47.30 — the rows a match names deleted, by the same shapes.
 * 47.38 — the rows read with their coded columns decoded.
 */
function selects<Row>(name: string): {
    rows: (driver: Driver, match?: Match<Row>) => Row[] | Promise<Row[]>
    remove: (driver: Driver, match: Match<Row>) => number | Promise<number>
} {
    const texts = new Map<string, string>()
    let shapedOn: object | undefined
    const shaped = (
        driver: Driver,
        description: Description,
        match: Match<Row> | undefined,
        verb: 'SELECT *' | 'DELETE',
    ): [string, unknown[]] => {
        if (driver.root !== shapedOn) {
            texts.clear()
            shapedOn = driver.root
        }
        const values: unknown[] = []
        const conditions: string[] = []
        if (match !== undefined)
            for (const column in match) {
                const value: unknown = match[column as keyof Row]
                if (value === undefined) continue
                if (!description.columns.has(column))
                    throw new Error(
                        `abide: table ${name} has no column ${JSON.stringify(column)}. RULEBOOK 47.32.`,
                    )
                conditions.push(
                    conditionOf(
                        driver.dialect,
                        name,
                        column,
                        description.codecs.get(column),
                        value,
                        values,
                    ),
                )
            }
        const shape = `${verb}|${conditions.join(' AND ')}`
        let text = texts.get(shape)
        if (text === undefined) {
            text =
                conditions.length === 0
                    ? `${verb} FROM ${name}`
                    : `${verb} FROM ${name} WHERE ${conditions.join(' AND ')}`
            texts.set(shape, text)
        }
        return [text, values]
    }
    return {
        rows: (driver, match) =>
            chain(described(driver, name), (description) => {
                const [text, values] = shaped(
                    driver,
                    description,
                    match,
                    'SELECT *',
                )
                // 47.55.
                return ranAsSpan(driver.dialect, text, rowCount, () =>
                    chain(driver.run(all<Row>(text, values)), (rows) =>
                        driver.dialect.decodes
                            ? decodeRows(rows, description.coded)
                            : rows,
                    ),
                )
            }),
        remove: (driver, match) =>
            chain(described(driver, name), (description) => {
                const [text, values] = shaped(
                    driver,
                    description,
                    match,
                    'DELETE',
                )
                return ranAsSpan(driver.dialect, text, countOf, () =>
                    driver.run(run(text, values)),
                )
            }),
    }
}

function countOf(count: number): number {
    return count
}

/** One row or a list of them, as a list. */
function listOf<Row>(rows: Row | readonly Row[]): readonly Row[] {
    return Array.isArray(rows) ? (rows as readonly Row[]) : [rows as Row]
}

/** 47.30 — the key `row` carries, which a write by key cannot go without. */
function keyOf(name: string, key: string, row: unknown): unknown {
    const id = (row as Record<string, unknown> | null)?.[key]
    if (id === undefined || id === null)
        throw new Error(
            `abide: a row written to table ${name} carries no ${key}. RULEBOOK 47.30.`,
        )
    return id
}

/**
 * 47.32, 47.33 — the condition `value` puts on `column`, its values pushed onto `values`, encoded as
 * the column's declared type says (47.39). NULL-SAFE as JSON is: a list holding `null` matches a
 * NULL, and `ne` is the dialect's null-safe inequality, so a NULL is not a value `ne: 'won'` refuses.
 * An empty list is no value at all and matches no row.
 */
function conditionOf(
    dialect: Dialect,
    name: string,
    column: string,
    codec: ColumnCodec | undefined,
    value: unknown,
    values: unknown[],
): string {
    const quoted = `"${column}"`
    if (value === null) return `${quoted} IS NULL`
    if (Array.isArray(value)) {
        const listed: unknown[] = []
        let nullable = false
        for (const each of value as unknown[]) {
            if (each === null) nullable = true
            else listed.push(scalarOf(name, column, codec, each))
        }
        const refuse = (reason: string): never => {
            throw new Error(
                `abide: table ${name}'s match on ${column} holds ${reason}. RULEBOOK 47.33.`,
            )
        }
        let among = ''
        if (listed.length > 0) {
            among = `${quoted} IN ${listText(dialect, listed, values.length + 1, refuse)}`
            bindList(dialect, listed, values, refuse)
        }
        if (nullable)
            return among === ''
                ? `${quoted} IS NULL`
                : `(${among} OR ${quoted} IS NULL)`
        return among === '' ? dialect.never : among
    }
    if (!isPlainObject(value))
        return pushed(
            dialect,
            `${quoted} =`,
            values,
            codec,
            codec === undefined ? value : encoded(codec, value),
        )
    const met: string[] = []
    for (const comparison in value) {
        const operator = COMPARISONS[comparison]
        if (operator === undefined)
            throw new Error(
                `abide: table ${name}'s match on ${column} names ${JSON.stringify(comparison)}, which is none of gt, gte, lt, lte, ne, like. RULEBOOK 47.33.`,
            )
        const bound = value[comparison]
        if (bound === undefined) continue
        const spelled = comparison === 'ne' ? dialect.distinct : operator
        if (bound === null) {
            if (comparison !== 'ne')
                throw new Error(
                    `abide: table ${name}'s match on ${column} compares ${comparison} to null, which orders nothing. RULEBOOK 47.33.`,
                )
            met.push(`${quoted} ${spelled} NULL`)
            continue
        }
        met.push(
            pushed(
                dialect,
                `${quoted} ${spelled}`,
                values,
                codec,
                scalarOf(name, column, codec, bound),
            ),
        )
    }
    // No comparison named is none to meet, as an AND of nothing is.
    return met.length === 0 ? dialect.always : met.join(' AND ')
}

/** `condition` followed by the placeholder of `value`, pushed onto `values`, as its column reads it. */
function pushed(
    dialect: Dialect,
    condition: string,
    values: unknown[],
    codec: ColumnCodec | undefined,
    value: unknown,
): string {
    values.push(value)
    return `${condition} ${placeholder(dialect, codec, values.length)}`
}

/** 47.39 — the placeholder of the value bound `at`th to a column of `codec`. */
function placeholder(
    dialect: Dialect,
    codec: ColumnCodec | undefined,
    at: number,
): string {
    const param = dialect.param(at)
    return codec === 'json' ? dialect.json(param) : param
}

/**
 * A value a list or a comparison holds, which is one value: no list or object nested in it; encoded
 * as its column's declared type says (47.39).
 */
function scalarOf(
    name: string,
    column: string,
    codec: ColumnCodec | undefined,
    value: unknown,
): unknown {
    if (Array.isArray(value) || isPlainObject(value))
        throw new Error(
            `abide: table ${name}'s match on ${column} nests a list or an object where a value goes. RULEBOOK 47.33.`,
        )
    return codec === undefined ? value : encoded(codec, value)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return !Array.isArray(value) && isPlainData(value)
}

/**
 * Where each database has had its change log made, and each table its triggers: the columns they
 * log, and the turn of `LOGGED` they were made at.
 */
const PREPARED = new WeakMap<
    object,
    Map<string, { signature: string; turn: number }>
>()

/**
 * 47.22, 47.23 — the change log, and the table's triggers naming every column it has now, or the
 * columns 47.40 logs and its key: made again the first time each database reaches the table, so a
 * column a migration added is captured, and again where this process asks to log more.
 */
function* prepare(
    driver: Driver,
    name: string,
    key: string | undefined,
): Body<void> {
    // 47.52 — WHAT A TRANSACTION MAKES, ITS ROLLBACK UNMAKES: the change log and the triggers made
    // inside one are made again at every reach until a reach outside one makes them for good.
    const lasting = !driver.inTransaction()
    let tables = PREPARED.get(driver.root)
    if (tables === undefined) {
        yield* logTables(driver, CHANGE_LOG)
        // The change log a release before this one kept in SQLite, and the triggers writing to it.
        if (driver.dialect.system === 'sqlite') yield* dropStale()
        tables = new Map()
        if (lasting) PREPARED.set(driver.root, tables)
    }
    const description = yield* describe(driver, name)
    const logged = LOGGED.get(name)
    let columns: string[]
    if (logged === undefined) columns = [...description.columns]
    else {
        const chosen = new Set(keyColumns(description, key))
        for (const column of logged) {
            if (!description.columns.has(column))
                throw new Error(
                    `abide: table ${name} has no column ${JSON.stringify(column)} to log. RULEBOOK 47.40.`,
                )
            chosen.add(column)
        }
        columns = [...chosen]
    }
    const signature = columns.join(',')
    const made = tables.get(name)
    if (made?.signature === signature) {
        if (lasting) made.turn = loggedTurn
        return
    }
    // 58.2 — numbered one past the log's last, kept or let go, as an append through the log numbers it.
    const triggers = driver.dialect.triggers({
        table: name,
        log: CHANGE_LOG,
        columns,
        // 47.53 — an update that leaves every column as it was is no change: an upsert matching a row
        // it writes nothing new to (`DO UPDATE SET x = x`) logs nothing and refreshes no reader.
        every: [...description.columns],
        next: `${lastSql(driver.dialect, CHANGE_LOG, `'${name}'`)} + 1`,
    })
    yield* transaction(function* () {
        yield* locked(driver, 'abide', 'setup')
        for (const statement of triggers) yield* exec(statement)
    })
    if (lasting) tables.set(name, { signature, turn: loggedTurn })
}

/** The change log a release before this one kept in SQLite, and the triggers writing to it. */
function* dropStale(): Body<void> {
    const stale = yield* all<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'abide\\_changes\\_%' ESCAPE '\\'",
    )
    for (const trigger of stale) yield* exec(`DROP TRIGGER "${trigger.name}"`)
    for (const old of [
        'abide_changes',
        'abide_changes_removed',
        'abide_changes_log',
    ])
        yield* exec(`DROP TABLE IF EXISTS ${old}`)
}

/**
 * 47.26 — one table's watch: its change log, what each change is told to — the refresh of each `rpc`
 * over the table — whether it has stopped (47.35), the ledger its `readable`s read (47.24), and how
 * far each of them has read, which the watch keeps the log for (47.28).
 */
type Watch = {
    log: SqliteLog
    followers: Set<() => void>
    broken: boolean
    changes: Ledger<Logged> | undefined
    readers: Set<{ position: number }>
    /**
     * Where the watch stands, and where each `readable` begins, while either is still being read:
     * a write through the table waits for them, so the change it makes is one they hear.
     */
    reading: Set<Promise<unknown>>
}

/** Once every position `watch` is reading has been read: at once where none is. */
function settled(watch: Watch): Promise<unknown> | undefined {
    return watch.reading.size === 0
        ? undefined
        : Promise.allSettled([...watch.reading])
}

/** `read` held in `watch`'s readings until it settles. */
function readingFor(watch: Watch, read: Promise<unknown>): void {
    const held = read.then(
        () => {
            watch.reading.delete(held)
        },
        () => {
            watch.reading.delete(held)
        },
    )
    watch.reading.add(held)
}

/** 47.23 — one change as the triggers log it: a row as JSON, `null` where there is none. */
type Logged = {
    op: 'insert' | 'update' | 'delete'
    row: Record<string, unknown> | null
    previous: Record<string, unknown> | null
}

/** 47.26 — per database or opener, each table's watch. */
const WATCHED = new WeakMap<object, Map<string, Watch>>()

/** 47.35 — the databases whose stopped watch has been said. */
const WARNED = new WeakSet<object>()

/** 47.26 — `name`'s watch over `owner`, made at its first use and begun again after the app's stop. */
function watchOf(
    owner: object,
    connection: () => Driver | Promise<Driver>,
    name: string,
): Watch {
    let watches = WATCHED.get(owner)
    if (watches === undefined) {
        watches = new Map()
        WATCHED.set(owner, watches)
    }
    const standing = watches.get(name)
    if (standing !== undefined) {
        if (!standing.broken) standing.log.resume()
        return standing
    }
    // 47.64 — THE WATCH IS THE DATABASE'S, NOT A CALLER'S: whatever reaches it first, each statement it
    // runs — its triggers made, its log read — runs outside the scope of a transaction open there.
    const pooled = (): Driver | Promise<Driver> => outside(connection)
    const watch: Watch = {
        log: sqliteLog(pooled, CHANGE_LOG, () => name),
        followers: new Set(),
        broken: false,
        changes: undefined,
        readers: new Set(),
        reading: new Set(),
    }
    watches.set(name, watch)
    // 47.35 — a database refusing the change log, read-only among them: said once per database,
    // and the writes made through its `table` are then all that refresh.
    const stopped = (thrown: unknown): void => {
        watch.broken = true
        if (WARNED.has(owner)) return
        WARNED.add(owner)
        WATCH_LOG.warning(
            `the watch of ${name} stopped: only writes made through its table refresh its rpc. RULEBOOK 47.35.`,
            thrown,
        )
    }
    const begun = (): void | Promise<void> => {
        if (watch.broken) return
        watch.log.watch?.(() => changed(watch))
        // 47.26 — the baseline taken as the table is first used, so a write before the first look is heard.
        const baseline = watch.log.look()
        watch.log.resume()
        return baseline
    }
    let reached: Driver | Promise<Driver>
    try {
        reached = pooled()
    } catch (thrown) {
        stopped(thrown)
        return watch
    }
    if (reached instanceof Promise)
        readingFor(watch, reached.then(begun, stopped))
    else begun()
    return watch
}

/** 47.26 — a change to the watched table, told to each `rpc` over it; 47.28 — and the log kept short. */
function changed(watch: Watch): void {
    for (const heard of watch.followers) heard()
    if (watch.broken) return
    let least = Number.POSITIVE_INFINITY
    for (const reader of watch.readers)
        if (reader.position < least) least = reader.position
    const trimmed = chain(watch.log.last(), (last) => {
        const through = Math.min(last - CHANGES_KEPT, least)
        if (through > 0) return watch.log.trim(through)
    })
    if (trimmed instanceof Promise)
        trimmed.catch((thrown) =>
            WATCH_LOG.warning(`the change log could not be trimmed.`, thrown),
        )
}

/**
 * 47.24, 47.25 — the table's changes from the moment the stream is reached, in order, their coded
 * columns decoded (47.38): a read of the ledger the log is (58.5), so a reader another process trimmed
 * past (58.15) or one over another file's log (58.17) errors.
 */
function changesOf<Row>(
    watch: Watch,
    connection: () => Driver | Promise<Driver>,
    name: string,
): { stream: ReadableStream<Change<Row>>; ended: () => boolean } {
    // Nothing is let go of while where the stream begins is still being read.
    const reading = { position: 0 }
    // 58.17 — the log that position counts in, which the ledger's read knows only once it is pulled.
    let origin: string | undefined
    const reached = chain(watch.log.last(), (position) =>
        chain(watch.log.origin(), (id) => {
            reading.position = position
            origin = id
        }),
    )
    if (reached instanceof Promise) readingFor(watch, reached)
    watch.readers.add(reading)
    const changes = (watch.changes ??= ledger<Logged>({ store: watch.log }))
    let source: ReadableStreamDefaultReader<Entry<Logged>> | undefined
    let ended = false
    const done = (): void => {
        ended = true
        watch.readers.delete(reading)
    }
    const rowOf = (
        row: Record<string, unknown> | null,
        coded: CodedColumn[],
    ): Row | undefined =>
        row === null ? undefined : (decodeRows([row], coded)[0] as Row)
    const stream = new ReadableStream<Change<Row>>(
        {
            pull: async (controller) => {
                try {
                    if (source === undefined) {
                        if (reached instanceof Promise) await reached
                        // 47.24 — a signal of its own, never aborted: handed none, the read ends with
                        // the run, request or job that reached the stream first (58.20), and every other
                        // reader of it with that.
                        source = changes({
                            from: reading.position,
                            signal: new AbortController().signal,
                        }).getReader()
                    }
                    if (origin !== undefined) {
                        const now = watch.log.origin()
                        if (
                            (now instanceof Promise ? await now : now) !==
                            origin
                        )
                            throw anotherLog()
                        origin = undefined
                    }
                    const next = await source.read()
                    if (next.done) {
                        done()
                        controller.close()
                        return
                    }
                    reading.position = next.value.seq
                    // 47.38 — decoded where the database reads a coded column as its storage.
                    const decoding = chain(connection(), (driver) =>
                        driver.dialect.decodes
                            ? chain(
                                  described(driver, name),
                                  (description) => description.coded,
                              )
                            : [],
                    )
                    const coded =
                        decoding instanceof Promise ? await decoding : decoding
                    const { op, row, previous } = next.value.entry
                    controller.enqueue({
                        op,
                        row: rowOf(row, coded),
                        previous: rowOf(previous, coded),
                    })
                } catch (thrown) {
                    // 47.24 — a row that does not decode ends this stream as a failed read does, and the
                    // next `readable` is a new one. The source is let go of: it may have failed on nothing.
                    done()
                    controller.error(thrown)
                    void source?.cancel().catch(() => {})
                }
            },
            cancel: async () => {
                done()
                await source?.cancel()
            },
        },
        { highWaterMark: 0 },
    )
    return { stream, ended: () => ended }
}

/**
 * 47.27, 47.30, 47.49 — rows upserted by their key, the columns they name updated on the row with
 * their key, or inserted and answered as stored, each batch one transaction. One statement per shape
 * of row, its columns checked and its SQL written once: a batch of rows with the same columns runs one
 * statement. 47.39 — each value encoded as its column's declared type says.
 */
function rowWrites<Row extends Record<string, unknown>>(
    name: string,
    key: string | undefined,
): {
    write: (
        driver: Driver,
        description: Description,
        rows: readonly Partial<Row>[],
        mode: Mode,
    ) => Row[] | Promise<Row[]>
} {
    const statements = new Map<
        string,
        {
            columns: string[]
            codecs: (ColumnCodec | undefined)[]
            text: string
        }
    >()
    // A statement is its database's: a driver of another starts the map over.
    let preparedOn: object | undefined
    const statementFor = (
        driver: Driver,
        description: Description,
        row: Partial<Row>,
        mode: Mode,
    ) => {
        if (driver.root !== preparedOn) {
            statements.clear()
            preparedOn = driver.root
        }
        // 47.30 — a column whose value is `undefined` is not named, as JSON leaves it out.
        const columns: string[] = []
        for (const column in row)
            if (row[column] !== undefined) columns.push(column)
        const shape = `${mode}:${columns.join(',')}`
        let prepared = statements.get(shape)
        // A cached shape's columns are identifiers, so no comma is in one: a row joining to the same
        // text with another count has a comma in a column, and is checked — and refused — afresh.
        if (
            prepared === undefined ||
            prepared.columns.length !== columns.length
        ) {
            for (const column of columns)
                if (!SQL_IDENTIFIER.test(column))
                    throw new Error(
                        `abide: ${name}'s column ${JSON.stringify(column)} is not an SQL identifier.`,
                    )
            const slotOf = (column: string, at: number): string =>
                placeholder(driver.dialect, description.codecs.get(column), at)
            const keys = keyColumns(description, key)
            const quoted: string[] = []
            const slots: string[] = []
            const updates: string[] = []
            const sets: string[] = []
            const others: string[] = []
            for (const column of columns) {
                quoted.push(`"${column}"`)
                slots.push(slotOf(column, slots.length + 1))
                if (keys.includes(column)) continue
                others.push(column)
                updates.push(`"${column}" = excluded."${column}"`)
                sets.push(`"${column}" = ${slotOf(column, sets.length + 1)}`)
            }
            const conflict =
                updates.length === 0
                    ? 'DO NOTHING'
                    : `DO UPDATE SET ${updates.join(', ')}`
            const target = keys.map((column) => `"${column}"`).join(', ')
            const where = keys
                .map(
                    (column, at) =>
                        `"${column}" = ${slotOf(column, sets.length + at + 1)}`,
                )
                .join(' AND ')
            // An update binds the columns it sets, then the key it names the row by.
            const ordered = mode === 'update' ? [...others, ...keys] : columns
            const inserted =
                columns.length === 0
                    ? `INSERT INTO ${name} DEFAULT VALUES`
                    : `INSERT INTO ${name} (${quoted.join(', ')}) VALUES (${slots.join(', ')})`
            const text =
                mode === 'update'
                    ? `UPDATE ${name} SET ${sets.join(', ')} WHERE ${where}`
                    : mode === 'insert'
                      ? `${inserted} RETURNING *`
                      : `${inserted} ON CONFLICT(${target}) ${conflict}`
            prepared = {
                columns: ordered,
                codecs: ordered.map((column) => description.codecs.get(column)),
                text,
            }
            statements.set(shape, prepared)
        }
        return prepared
    }
    return {
        /**
         * Each row's statement run with its values, encoded per 47.39, in one transaction, written as
         * one span carrying each statement the batch ran (47.55).
         */
        write: (driver, description, rows, mode) => {
            const keys = keyColumns(description, key).length
            const texts = new Set<string>()
            const stored: Row[] = []
            const batch = function* (): Body<number> {
                let written = 0
                for (const row of rows) {
                    // An update naming no column but its key changes nothing.
                    if (mode === 'update' && definedCount(row) <= keys) continue
                    const { columns, codecs, text } = statementFor(
                        driver,
                        description,
                        row,
                        mode,
                    )
                    const values = new Array<unknown>(columns.length)
                    for (let at = 0; at < columns.length; at += 1) {
                        const value = row[columns[at] as string]
                        const codec = codecs[at]
                        values[at] =
                            codec === undefined ? value : encoded(codec, value)
                    }
                    texts.add(text)
                    if (mode === 'insert')
                        stored.push((yield* first<Row>(text, values)) as Row)
                    else yield* run(text, values)
                    written += 1
                }
                return written
            }
            return chain(
                ranAsSpan(driver.dialect, texts, countOf, () =>
                    driver.run(transaction(batch)),
                ),
                () =>
                    driver.dialect.decodes
                        ? decodeRows(stored, description.coded)
                        : stored,
            )
        },
    }
}

/** How a row is written: upserted by its key, updated by it, or inserted and answered. */
type Mode = 'upsert' | 'update' | 'insert'

/** How many of `row`'s columns hold a value: `undefined` is no value (47.30). */
function definedCount(row: object): number {
    let count = 0
    for (const column in row)
        if ((row as Record<string, unknown>)[column] !== undefined) count += 1
    return count
}

/**
 * 47.27 — rows upserted by their key, a turn's writes one transaction: the table's own `upsert`, so a
 * row with no key is refused (47.30) and a commit refreshes at once (47.31).
 */
function upserts<Row extends Record<string, unknown>>(
    commit: (rows: Row[]) => void | Promise<void>,
): WritableStream<Row> {
    let buffered: Row[] = []
    let flushing: Promise<void> | undefined
    let failed: unknown
    let timer: ReturnType<typeof setTimeout> | undefined
    const flush = (): Promise<void> => {
        if (timer !== undefined) clearTimeout(timer)
        timer = undefined
        flushing ??= Promise.resolve().then(async () => {
            flushing = undefined
            if (buffered.length === 0) return
            const batch = buffered
            buffered = []
            try {
                const committed = commit(batch)
                if (committed instanceof Promise) await committed
            } catch (thrown) {
                failed = thrown
            }
        })
        return flushing
    }
    return new WritableStream<Row>({
        write: async (row) => {
            if (failed !== undefined) throw failed
            buffered.push(row)
            // 47.27 — a full batch waits for its commit, so a writer faster than the table is held.
            if (buffered.length >= BATCH) {
                await flush()
                if (failed !== undefined) throw failed
                return
            }
            timer ??= setTimeout(() => void flush(), 0)
        },
        close: async () => {
            await flush()
            if (failed !== undefined) throw failed
        },
    })
}

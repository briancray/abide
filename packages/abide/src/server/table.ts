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

import { isFailed } from '#shared/Failed.ts'
import { isPlainData } from '#shared/isPlainData.ts'
import {
    anotherLog,
    type Ledger,
    ledger,
    type Logged as LoggedEntry,
} from '#shared/ledger.ts'
import { namedLogger } from '#shared/log.ts'
import { LOG_PAGE } from '#shared/LOG_PAGE.ts'
import type { Match } from '#shared/Match.ts'
import { isThenable } from '#shared/reactive/isThenable.ts'
import { refuse } from '#shared/refuse.ts'
import { refreshEach, type Refreshed, type RpcSource } from '#shared/rpc.ts'
import { RPC_SOURCE } from '#shared/RPC_SOURCE.ts'
import { SOURCE_MEMBERS } from '#shared/SOURCE_MEMBERS.ts'

import { bindList, listText, slotsOf } from './boundList.ts'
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
import { ranAsSpan } from './ranAsSpan.ts'
import { SQL_IDENTIFIER } from './SQL_IDENTIFIER.ts'
import { lastSql, logTables, type SqlLog, sqlLog } from './stores/sqlLog.ts'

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
export type Table<Row, Written = Row, Inserted = Written> = ((
    match?: Match<Row>,
) => Row[]) & {
    /** 47.49 — rows inserted, their key assigned where SQLite assigns it, answered as stored. */
    insert(rows: Inserted | readonly Inserted[]): Row[]
    /** 47.30 — rows upserted by key: inserted, or replacing the row with their key. */
    upsert(rows: Written | readonly Written[]): void
    /** 47.30 — the columns each row names written onto the row with its key; the rest are left. */
    update(rows: Partial<Row> | readonly Partial<Row>[]): void
    /** 47.30 — the rows `match` names deleted, and how many there were. */
    delete(match: Match<Row>): number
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
        Narrowed<Inserted, Narrow>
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
    /** 47.27 — the column rows are upserted by: the table's primary key, else `id`, by default. */
    key?: (keyof Row & string) | undefined
    /** 47.40 — the columns a change records beside the key's; every column by default. */
    logged?: readonly (keyof Row & string)[] | undefined
    /**
     * 47.60 — what a committed change to the table `refresh`es beside its own `rpc`: a list, or what
     * returns one for the change — `(change) => [`item:${change.row?.id}`]`.
     */
    refreshes?:
        | Refreshed
        | ((change: Change<Row>) => Refreshed | PromiseLike<Refreshed>)
        | undefined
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
 * upsert by its key (47.22-47.28). A change refreshes the `GET` of an `rpc` over it (47.26), and what
 * its `refreshes` names (47.60).
 */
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
    database: Database | (() => Database),
    name: string,
    options?: TableOptions<Row>,
): Table<Row> {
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
    if (options?.refreshes !== undefined)
        refreshing(database, name, options.refreshes as Refreshes)
    const acquire = typeof database === 'function' ? database : () => database
    // 47.36 — nothing is opened here: the database, its change log and the table's watch wait for the
    // table's first use, so a module declaring tables can be imported without a file.
    const connection = preparedConnection(acquire, name, key)
    let readable:
        | { stream: ReadableStream<Change<Row>>; ended: () => boolean }
        | undefined
    let writable: WritableStream<Row> | undefined
    // 47.35 — READ ON THE CONNECTION AS IT IS: a database refusing the change log is still read.
    const read = selects<Row>(acquire, name)
    const writes = rowWrites<Row>(name, key)
    // 47.26, 47.31 — a write made here is heard at once: the table's `rpc` is refreshed now, and
    // the watch's next look does not hear it again. 47.41 — save inside a transaction, whose commit
    // the watch's next look hears, and whose rollback it never does.
    const wrote = (db: Database, count: number): number => {
        if (count === 0) return count
        const watch = watchOf(database, connection, name)
        if (watch.broken) changed(watch, undefined)
        else if (!db.inTransaction) watch.log.look()
        return count
    }
    const keyed = (db: Database, rows: readonly Partial<Row>[]): void => {
        const columns = keyColumns(describe(db, name), key)
        for (const row of rows)
            for (const column of columns) keyOf(name, column, row)
    }
    const upsert = (rows: Row | readonly Row[]): void => {
        const each = listOf(rows)
        const db = connection()
        keyed(db, each)
        writes.upsert(db, each)
        wrote(db, each.length)
    }
    const update = (rows: Partial<Row> | readonly Partial<Row>[]): void => {
        const each = listOf(rows)
        const db = connection()
        keyed(db, each)
        writes.update(db, each)
        wrote(db, each.length)
    }
    const remove = (match: Match<Row>): number => {
        const db = connection()
        return wrote(db, read.remove(db, match))
    }
    // 47.48 — the run a call is made in does not follow the table. 47.28 — the call still begins the
    // watch, which keeps the change log short for a table written only by statements of the app's own.
    const called = (match?: Match<Row>): Row[] => {
        const rows = read.rows(match)
        watchOf(database, connection, name)
        return rows
    }
    const insert = (rows: Row | readonly Row[]): Row[] => {
        const each = listOf(rows)
        const db = connection()
        const stored = writes.insert(db, each)
        wrote(db, stored.length)
        return stored
    }
    // 16.117 — read by `rpc`: its `GET` the rows for a match, typed by its columns on the connection
    // as it is (16.125, 47.35), and its `upsert`, `update` and `delete` by their verbs. 47.26 — THE
    // TABLE TELLS ITS OWN `rpc`, as a memo's write reaches the `GET` serving it: each run of the `GET`
    // follows again, so a watch the app's stop ended is begun again by the next read.
    const source = (heard: () => void): RpcSource => {
        const own: Record<string, (...given: unknown[]) => unknown> = {
            upsert: upsert as (...given: unknown[]) => unknown,
            update: update as (...given: unknown[]) => unknown,
            delete: remove as (...given: unknown[]) => unknown,
        }
        const follow = (): void => {
            watchOf(database, connection, name).followers.add(heard)
        }
        // 47.59 — AT EACH REACH OF THE `GET`, before what it holds answers: a commit since the watch's
        // last look, by any connection, refreshes it first, and a poll the app's stop ended is begun
        // again (58.18). Nothing is looked at before the table's first use, as nothing holds a read.
        const look = (): void => {
            const standing = WATCHED.get(database)?.get(name)
            if (standing === undefined || standing.broken) return
            standing.log.resume()
            standing.log.look()
        }
        const args = matchGate(() => describe(acquire(), name).match)
        return {
            read: (match?: Match<Row>) => called(match),
            ...SOURCE_MEMBERS.table,
            write: (member) => own[member],
            follow,
            look,
            global: true,
            args,
            positions: undefined,
            // 16.118 — a match or a write naming a column `columns` leaves out is refused at 400.
            columns: (columns) => ({
                read: (match?: Match<Row>) => {
                    const checked = withinColumns(name, columns, 'match', match)
                    return isFailed(checked)
                        ? checked
                        : projected(called(checked as Match<Row>), columns)
                },
                ...SOURCE_MEMBERS.table,
                write: (member) => {
                    const write = own[member] as (given: unknown) => unknown
                    return (given) => {
                        const checked = withinColumns(
                            name,
                            columns,
                            member,
                            given,
                        )
                        return isFailed(checked) ? checked : write(checked)
                    }
                },
                follow,
                look,
                global: true,
                args,
                columns: undefined,
                positions: undefined,
            }),
        }
    }
    return Object.defineProperties(called, {
        [RPC_SOURCE]: { value: source },
        insert: { value: insert },
        upsert: { value: upsert },
        update: { value: update },
        delete: { value: remove },
        // 47.22 — reached, the table is prepared, and a table the database does not hold throws here.
        readable: {
            get() {
                connection()
                // 47.24 — one stream while it runs; one cancelled or errored is followed by a new one.
                if (readable === undefined || readable.ended())
                    readable = changesOf<Row>(
                        watchOf(database, connection, name),
                        connection,
                        name,
                    )
                return readable.stream
            },
        },
        as: { value: () => called },
        writable: {
            get() {
                connection()
                writable ??= upserts<Row>(upsert)
                return writable
            },
        },
    }) as Table<Row>
}

/** 16.118 — the rows with only the columns `columns` names. */
function projected(
    rows: readonly Record<string, unknown>[],
    columns: readonly string[],
): Record<string, unknown>[] {
    const kept: Record<string, unknown>[] = []
    for (const row of rows) {
        const picked: Record<string, unknown> = {}
        for (const column of columns)
            if (column in row) picked[column] = row[column]
        kept.push(picked)
    }
    return kept
}

/** 16.118 — `given` refused where it names a column `columns` leaves out, else handed back. */
function withinColumns(
    name: string,
    columns: readonly string[],
    member: string,
    given: unknown,
): unknown {
    const each = Array.isArray(given) ? given : [given]
    for (const row of each) {
        if (row === undefined || row === null) continue
        for (const column of Object.keys(row as object))
            if (!columns.includes(column))
                return refuse(
                    400,
                    `${name}'s ${member} names ${JSON.stringify(column)}, which its rpc's columns leave out. RULEBOOK 16.118.`,
                )
    }
    return given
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

/** 47.37 — each `Database`'s tables, described the first time each is reached through it. */
const DESCRIBED = new WeakMap<Database, Map<string, Description>>()

/** 47.37 — `name` as `db` holds it; 47.22 — a table it does not hold is refused. */
function describe(db: Database, name: string): Description {
    let tables = DESCRIBED.get(db)
    if (tables === undefined) {
        tables = new Map()
        DESCRIBED.set(db, tables)
    }
    const standing = tables.get(name)
    if (standing !== undefined) return standing
    const found = db.query(`PRAGMA table_info(${name})`).all() as {
        name: string
        type: string
        pk: number
    }[]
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

function logging(name: string, logged: readonly string[] | undefined): void {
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

/** 47.60 — what one `table` was given as `refreshes`. */
type Refreshes = NonNullable<TableOptions<Record<string, unknown>>['refreshes']>

/**
 * 47.60 — per database or opener, what the `table`s of each name were given: filed as each is declared,
 * which opens nothing (47.36), so a table used through one is refreshed for by every other.
 */
const REFRESHES = new WeakMap<object, Map<string, Set<Refreshes>>>()

function refreshing(owner: object, name: string, refreshes: Refreshes): void {
    let names = REFRESHES.get(owner)
    if (names === undefined) {
        names = new Map()
        REFRESHES.set(owner, names)
    }
    const filed = names.get(name)
    if (filed === undefined) names.set(name, new Set([refreshes]))
    else filed.add(refreshes)
}

/** `acquire`'s `Database`, with `name`'s change log and triggers made on it (47.23). */
function preparedConnection(
    acquire: () => Database,
    name: string,
    key: string | undefined,
): () => Database {
    return () => {
        const db = acquire()
        prepare(db, name, key)
        return db
    }
}

/**
 * 47.32, 47.33 — the rows of `name`, or those every column `match` names matches: one statement per
 * shape of match — its columns, the slots of each list and the comparisons named — each column
 * checked against the table's own; and 47.30 — the rows a match names deleted, by the same shapes.
 * 47.38 — the rows read with their coded columns decoded.
 */
function selects<Row>(
    acquire: () => Database,
    name: string,
): {
    rows: (match?: Match<Row>) => Row[]
    remove: (db: Database, match: Match<Row>) => number
} {
    const statements = new Map<
        string,
        { statement: ReturnType<Database['query']>; text: string }
    >()
    let preparedOn: Database | undefined
    const shaped = (
        db: Database,
        description: Description,
        match: Match<Row> | undefined,
        verb: 'SELECT *' | 'DELETE',
    ): [
        { statement: ReturnType<Database['query']>; text: string },
        unknown[],
    ] => {
        if (db !== preparedOn) {
            statements.clear()
            preparedOn = db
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
                        name,
                        column,
                        description.codecs.get(column),
                        value,
                        values,
                    ),
                )
            }
        // 47.30 — refused on the conditions built rather than the keys given: a column named only
        // with `undefined`, or a comparison holding none, puts no condition on a row.
        if (verb === 'DELETE' && conditions.every((each) => each === '1'))
            throw new Error(
                `abide: a delete from table ${name} names no column, which would delete every row. RULEBOOK 47.30.`,
            )
        const shape = `${verb}|${conditions.join(' AND ')}`
        let prepared = statements.get(shape)
        if (prepared === undefined) {
            const text =
                conditions.length === 0
                    ? `${verb} FROM ${name}`
                    : `${verb} FROM ${name} WHERE ${conditions.join(' AND ')}`
            prepared = { statement: db.query(text), text }
            statements.set(shape, prepared)
        }
        return [prepared, values]
    }
    return {
        rows: (match) => {
            const db = acquire()
            const description = describe(db, name)
            const [{ statement, text }, values] = shaped(
                db,
                description,
                match,
                'SELECT *',
            )
            // 47.55.
            return ranAsSpan(text, () =>
                decodeRows(
                    statement.all(...(values as never[])) as Row[],
                    description.coded,
                ),
            )
        },
        remove: (db, match) => {
            const [{ statement, text }, values] = shaped(
                db,
                describe(db, name),
                match,
                'DELETE',
            )
            return ranAsSpan(
                text,
                () => statement.run(...(values as never[])).changes,
            )
        },
    }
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
 * NULL, and `ne` is `IS NOT`, so a NULL is not a value `ne: 'won'` refuses. An empty list is no
 * value at all and matches no row.
 */
function conditionOf(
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
        const slots = slotsOf(listed.length)
        const among = slots === 0 ? '' : `${quoted} IN ${listText(slots)}`
        if (slots !== 0)
            bindList(listed, slots, values as never[], (reason) => {
                throw new Error(
                    `abide: table ${name}'s match on ${column} holds ${reason}. RULEBOOK 47.33.`,
                )
            })
        if (nullable)
            return among === ''
                ? `${quoted} IS NULL`
                : `(${among} OR ${quoted} IS NULL)`
        return among === '' ? '0' : among
    }
    if (!isPlainObject(value))
        return pushed(
            `${quoted} = ?`,
            values,
            codec === undefined ? value : encoded(codec, value),
        )
    const met: string[] = []
    for (const comparison in value) {
        const operator = COMPARISONS[comparison]
        if (operator === undefined)
            throw new Error(
                `abide: table ${name}'s match on ${column} names ${JSON.stringify(comparison)}, which is none of ${Object.keys(COMPARISONS).join(', ')}. RULEBOOK 47.33.`,
            )
        const bound = value[comparison]
        if (bound === undefined) continue
        if (bound === null) {
            if (comparison !== 'ne')
                throw new Error(
                    `abide: table ${name}'s match on ${column} compares ${comparison} to null, which orders nothing. RULEBOOK 47.33.`,
                )
            met.push(`${quoted} IS NOT NULL`)
            continue
        }
        met.push(
            pushed(
                `${quoted} ${operator} ?`,
                values,
                scalarOf(name, column, codec, bound),
            ),
        )
    }
    // No comparison named is none to meet, as an AND of nothing is.
    return met.length === 0 ? '1' : met.join(' AND ')
}

function pushed(condition: string, values: unknown[], value: unknown): string {
    values.push(value)
    return condition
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

/** Where each `Database` has had its change log made, and each table its triggers, as logged. */
const PREPARED = new WeakMap<Database, Map<string, string>>()

/**
 * 47.22, 47.23 — the change log, and the table's triggers naming every column it has now, or the
 * columns 47.40 logs and its key: made again the first time each `Database` reaches the table, so a
 * column a migration added is captured, and again where this process asks to log more.
 */
function prepare(db: Database, name: string, key: string | undefined): void {
    // 47.52 — WHAT A TRANSACTION MAKES, ITS ROLLBACK UNMAKES: the change log and the triggers made
    // inside one are made again at every reach until a reach outside one makes them for good.
    const lasting = !db.inTransaction
    let tables = PREPARED.get(db)
    if (tables === undefined) {
        logTables(db, CHANGE_LOG)
        // The change log a release before this one kept, and the triggers writing to it.
        const stale = db
            .query(
                "SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'abide\\_changes\\_%' ESCAPE '\\'",
            )
            .all() as { name: string }[]
        for (const trigger of stale) db.run(`DROP TRIGGER "${trigger.name}"`)
        for (const old of [
            'abide_changes',
            'abide_changes_removed',
            'abide_changes_log',
        ])
            db.run(`DROP TABLE IF EXISTS ${old}`)
        tables = new Map()
        if (lasting) PREPARED.set(db, tables)
    }
    const description = describe(db, name)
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
    if (tables.get(name) === signature) return
    const objectOf = (side: 'NEW' | 'OLD'): string => {
        const pairs: string[] = []
        for (const column of columns)
            pairs.push(`'${column}', ${side}."${column}"`)
        return `json_object(${pairs.join(', ')})`
    }
    // 47.53 — an update that leaves every column as it was is no change: an upsert matching a row it
    // writes nothing new to (`DO UPDATE SET x = x`) logs nothing and refreshes no reader.
    const every = [...description.columns].map((column) => `"${column}"`)
    const changing = `WHEN (${every.map((column) => `NEW.${column}`).join(', ')}) IS NOT (${every.map((column) => `OLD.${column}`).join(', ')})`
    const triggers: [string, string, string, string, string][] = [
        ['insert', 'INSERT', '', objectOf('NEW'), 'NULL'],
        ['update', 'UPDATE', changing, objectOf('NEW'), objectOf('OLD')],
        ['delete', 'DELETE', '', 'NULL', objectOf('OLD')],
    ]
    // 58.2 — numbered one past the log's last, kept or let go, as an append through the log numbers it.
    const next = `${lastSql(CHANGE_LOG, `'${name}'`)} + 1`
    const now = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)"
    // 47.63 — immediate: dropping a trigger reads first, and a read made to write waits for no one.
    db.transaction(() => {
        for (const [op, event, when, row, previous] of triggers) {
            db.run(`DROP TRIGGER IF EXISTS ${CHANGE_LOG}_${name}_${op}`)
            db.run(
                `CREATE TRIGGER ${CHANGE_LOG}_${name}_${op} AFTER ${event} ON ${name} ${when} BEGIN INSERT INTO ${CHANGE_LOG}_log (log, seq, at, key, entry) VALUES ('${name}', ${next}, ${now}, NULL, json_object('op', '${op}', 'row', ${row}, 'previous', ${previous})); END`,
            )
        }
    }).immediate()
    if (lasting) tables.set(name, signature)
}

/**
 * 47.26 — one table's watch: its change log, what each change is told to — the refresh of each `rpc`
 * over the table — whether it has stopped (47.35), the ledger its `readable`s read (47.24), and how
 * far each of them has read, which the watch keeps the log for (47.28).
 */
type Watch = {
    owner: object
    connection: () => Database
    name: string
    log: SqlLog
    followers: Set<() => void>
    broken: boolean
    changes: Ledger<Logged> | undefined
    readers: Set<{ position: number }>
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
    connection: () => Database,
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
    const watch: Watch = {
        owner,
        connection,
        name,
        log: sqlLog(connection, CHANGE_LOG, () => name),
        followers: new Set(),
        broken: false,
        changes: undefined,
        readers: new Set(),
    }
    watches.set(name, watch)
    try {
        connection()
    } catch (thrown) {
        // 47.35 — a database refusing the change log, read-only among them: said once per database,
        // and the writes made through its `table` are then all that refresh.
        watch.broken = true
        if (!WARNED.has(owner)) {
            WARNED.add(owner)
            WATCH_LOG.warning(
                `the watch of ${name} stopped: only writes made through its table refresh its rpc. RULEBOOK 47.35.`,
                thrown,
            )
        }
        return watch
    }
    watch.log.watch((from) => changed(watch, from))
    // 47.26 — the baseline taken as the table is first used, so a write before the first look is heard.
    watch.log.resume()
    return watch
}

/**
 * 47.26, 47.60 — a change to the watched table, told to each `rpc` over it and to what its `refreshes`
 * name; 47.28 — and the log kept short. `from` is the last change passed before, `undefined` where
 * what changed cannot be read.
 */
function changed(watch: Watch, from: number | undefined): void {
    for (const heard of watch.followers) heard()
    const given = REFRESHES.get(watch.owner)?.get(watch.name)
    if (given !== undefined) refreshFor(watch, given, from)
    if (watch.broken) return
    let least = Number.POSITIVE_INFINITY
    for (const reader of watch.readers)
        if (reader.position < least) least = reader.position
    const through = Math.min(watch.log.last() - CHANGES_KEPT, least)
    if (through > 0) watch.log.trim(through)
}

/**
 * 47.60 — what each `refreshes` names for the changes past `from`, refreshed as one: a tag a thousand
 * rows name is refreshed once.
 */
function refreshFor(
    watch: Watch,
    given: ReadonlySet<Refreshes>,
    from: number | undefined,
): void {
    const warn = (failure: unknown): void =>
        WATCH_LOG.warning(
            `the refreshes of ${watch.name} failed, and its change is kept. RULEBOOK 47.62.`,
            failure,
        )
    const refreshAll = (named: Set<Refreshed[number]>): void => {
        const entries = [...named]
        named.clear()
        try {
            // A list holds no promise, so this one is refreshed as it returns.
            void refreshEach(entries)
        } catch (failure) {
            warn(failure)
        }
    }
    const named = new Set<Refreshed[number]>()
    const asking: ((change: Change<Record<string, unknown>>) => unknown)[] = []
    for (const refreshes of given)
        if (typeof refreshes === 'function') asking.push(refreshes)
        else for (const entry of refreshes) named.add(entry)
    if (asking.length > 0 && from !== undefined) {
        const { coded } = describe(watch.connection(), watch.name)
        // What promises settled to, refreshed as one for all that settle together: each on its own
        // refreshed a tag once a row, and waiting on every one let one that never settles hold the rest.
        const late = new Set<Refreshed[number]>()
        const landed = (answered: Refreshed): void => {
            for (const entry of answered) {
                if (late.size === 0) queueMicrotask(() => refreshAll(late))
                late.add(entry)
            }
        }
        const settle = (answered: unknown): void => {
            if (isThenable(answered))
                Promise.resolve(answered as PromiseLike<Refreshed>)
                    .then(landed)
                    .catch(warn)
            else for (const entry of answered as Refreshed) named.add(entry)
        }
        for (let at = from; ;) {
            const page = watch.log.since(at) as LoggedEntry<Logged>[]
            for (const { entry } of page) {
                const change = changeOf<Record<string, unknown>>(entry, coded)
                for (const ask of asking)
                    try {
                        settle(ask(change))
                    } catch (failure) {
                        warn(failure)
                    }
            }
            const last = page.at(-1)
            if (last === undefined || page.length < LOG_PAGE) break
            at = last.seq
        }
    }
    if (named.size > 0) refreshAll(named)
}

/** One logged change as a reader is handed it: its rows' coded columns decoded (47.38). */
function changeOf<Row>(logged: Logged, coded: CodedColumn[]): Change<Row> {
    const rowOf = (row: Record<string, unknown> | null): Row | undefined =>
        row === null ? undefined : (decodeRows([row], coded)[0] as Row)
    return {
        op: logged.op,
        row: rowOf(logged.row),
        previous: rowOf(logged.previous),
    }
}

/**
 * 47.24, 47.25 — the table's changes from the moment the stream is reached, in order, their coded
 * columns decoded (47.38): a read of the ledger the log is (58.5), so a reader another process trimmed
 * past (58.15) or one over another file's log (58.17) errors.
 */
function changesOf<Row>(
    watch: Watch,
    connection: () => Database,
    name: string,
): { stream: ReadableStream<Change<Row>>; ended: () => boolean } {
    const reading = { position: watch.log.last() }
    // 58.17 — the log that position counts in, which the ledger's read knows only once it is pulled.
    let origin: string | undefined = watch.log.origin()
    watch.readers.add(reading)
    watch.changes ??= ledger<Logged>({ store: watch.log })
    // 47.24 — a signal of its own, never aborted: handed none, the read ends with the run, request or
    // job that reached the stream first (58.20), and every other reader of it with that.
    const source = watch
        .changes({
            from: reading.position,
            signal: new AbortController().signal,
        })
        .getReader()
    let ended = false
    const done = (): void => {
        ended = true
        watch.readers.delete(reading)
    }
    const stream = new ReadableStream<Change<Row>>(
        {
            pull: async (controller) => {
                try {
                    if (origin !== undefined) {
                        if (watch.log.origin() !== origin) throw anotherLog()
                        origin = undefined
                    }
                    const next = await source.read()
                    if (next.done) {
                        done()
                        controller.close()
                        return
                    }
                    reading.position = next.value.seq
                    const { coded } = describe(connection(), name)
                    controller.enqueue(changeOf<Row>(next.value.entry, coded))
                } catch (thrown) {
                    // 47.24 — a row that does not decode ends this stream as a failed read does, and the
                    // next `readable` is a new one. The source is let go of: it may have failed on nothing.
                    done()
                    controller.error(thrown)
                    void source.cancel().catch(() => {})
                }
            },
            cancel: async () => {
                done()
                await source.cancel()
            },
        },
        { highWaterMark: 0 },
    )
    return { stream, ended: () => ended }
}

/**
 * 47.27, 47.30 — rows upserted by their key, or the columns they name updated on the row with their
 * key, each batch one transaction. One statement per shape of row, its columns checked and its SQL
 * written once: a batch of rows with the same columns runs one prepared statement. 47.39 — each value
 * encoded as its column's declared type says.
 */
function rowWrites<Row extends Record<string, unknown>>(
    name: string,
    key: string | undefined,
): {
    upsert: (db: Database, rows: readonly Row[]) => void
    update: (db: Database, rows: readonly Partial<Row>[]) => void
    insert: (db: Database, rows: readonly Partial<Row>[]) => Row[]
} {
    const statements = new Map<
        string,
        {
            columns: string[]
            codecs: (ColumnCodec | undefined)[]
            statement: ReturnType<Database['query']>
            text: string
        }
    >()
    // A statement is its database's: a `connection` handing back another starts the map over.
    let preparedOn: Database | undefined
    const statementFor = (
        db: Database,
        description: Description,
        row: Partial<Row>,
        mode: Mode,
    ) => {
        if (db !== preparedOn) {
            statements.clear()
            preparedOn = db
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
            const keys = keyColumns(description, key)
            const quoted: string[] = []
            const slots: string[] = []
            const updates: string[] = []
            const sets: string[] = []
            const others: string[] = []
            for (const column of columns) {
                quoted.push(`"${column}"`)
                slots.push('?')
                if (keys.includes(column)) continue
                others.push(column)
                updates.push(`"${column}" = excluded."${column}"`)
                sets.push(`"${column}" = ?`)
            }
            const conflict =
                updates.length === 0
                    ? 'DO NOTHING'
                    : `DO UPDATE SET ${updates.join(', ')}`
            const target = keys.map((column) => `"${column}"`).join(', ')
            const where = keys.map((column) => `"${column}" = ?`).join(' AND ')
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
                statement: db.query(text),
                text,
            }
            statements.set(shape, prepared)
        }
        return prepared
    }
    /**
     * Each row's statement run with its values, encoded per 47.39, in one transaction, written as one
     * span carrying each statement the batch ran (47.55).
     */
    const each = (
        db: Database,
        rows: readonly Partial<Row>[],
        mode: Mode,
        ran: (
            statement: ReturnType<Database['query']>,
            values: unknown[],
        ) => void,
    ): void => {
        const description = describe(db, name)
        const keys = keyColumns(description, key).length
        const texts = new Set<string>()
        ranAsSpan(
            texts,
            db.transaction(() => {
                let written = 0
                for (const row of rows) {
                    // An update naming no column but its key changes nothing.
                    if (mode === 'update' && definedCount(row) <= keys) continue
                    const { columns, codecs, statement, text } = statementFor(
                        db,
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
                    ran(statement, values)
                    written += 1
                }
                return written
            }),
        )
    }
    const run = (
        statement: ReturnType<Database['query']>,
        values: unknown[],
    ) => {
        statement.run(...(values as never[]))
    }
    return {
        upsert: (db, rows) => each(db, rows, 'upsert', run),
        update: (db, rows) => each(db, rows, 'update', run),
        insert: (db, rows) => {
            const stored: Row[] = []
            each(db, rows, 'insert', (statement, values) => {
                stored.push(statement.get(...(values as never[])) as Row)
            })
            return decodeRows(stored, describe(db, name).coded)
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
    commit: (rows: Row[]) => void,
): WritableStream<Row> {
    let buffered: Row[] = []
    let flushing: Promise<void> | undefined
    let failed: unknown
    let timer: ReturnType<typeof setTimeout> | undefined
    const flush = (): Promise<void> => {
        if (timer !== undefined) clearTimeout(timer)
        timer = undefined
        flushing ??= Promise.resolve().then(() => {
            flushing = undefined
            if (buffered.length === 0) return
            const batch = buffered
            buffered = []
            try {
                commit(batch)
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

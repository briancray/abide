// ONE BODY, TWO RUNNERS. What `table`, `sql` and a log in SQL do is written once, as a generator
// yielding each statement it runs; the database's driver answers each yield. `bun:sqlite` answers at
// once, so a SQLite body runs to its end inside the call and the call answers a value; `Bun.SQL`
// answers a promise, so a Postgres body is awaited step by step and the call answers a promise. The
// generator is the only cost the synchronous side pays for sharing the body: ~25 ns a call, against
// a statement's microseconds.
//
// What differs between the two is SQL TEXT, and it lives in the `Dialect` each driver carries.

import { Database, type Statement } from 'bun:sqlite'

import { SQL } from 'bun'

import { DRIVING } from './DRIVING.ts'
import { postgresDriverOf } from './postgres.ts'
import { SLOTTED_AT_MOST } from './SLOTTED_AT_MOST.ts'

/** How a database answers a call: at once, as `bun:sqlite` does, or as a promise, as `Bun.SQL` does. */
export type Answer = 'sync' | 'async'

/** `T` as a database answering `Mode` hands it back. */
export type Answered<Mode extends Answer, T> = Mode extends 'async'
    ? Promise<T>
    : T

/** A row as a statement answers it. */
export type Row = Record<string, unknown>

/** 47.38 — a statement's columns and the type each declares, where the driver can say. */
export type Declared = { names: string[]; types: (string | null)[] }

/** What a body asks its driver for. */
export type Step =
    | { op: 'all'; text: string; values: readonly unknown[] }
    | { op: 'run'; text: string; values: readonly unknown[] }
    | { op: 'exec'; text: string }
    | { op: 'declared'; text: string }
    | { op: 'transaction'; body: () => Body<unknown> }

/** A body: a generator yielding statements, answered by its driver, and returning its value. */
export type Body<T> = Generator<Step, T, unknown>

/** 47.23 — what a table's triggers log: its changes, into `log`, numbered by `next`. */
export type ChangeLog = {
    table: string
    log: string
    /** The columns each change carries (47.40). */
    columns: readonly string[]
    /** Every column the table holds, which an update must change one of to be a change (47.53). */
    every: readonly string[]
    /** 58.2 — the SQL answering the number the next change takes. */
    next: string
}

/** The SQL text one database writes differently from another. */
export type Dialect = {
    /** 47.54 — the `db.system.name` a span carries. */
    system: 'sqlite' | 'postgresql'
    /** The placeholder for the value bound `at`th, from 1, written once in a statement. */
    param: (at: number) => string
    /** The placeholder for the value bound `at`th, from 1, written more than once in a statement. */
    numbered: (at: number) => string
    /** 47.33 — inequality that reads NULL as a value: `ne`, and a row compared with another. */
    distinct: string
    /** The larger of two values. */
    greatest: string
    /** A condition no row meets, and one every row does. */
    never: string
    always: string
    /** 47.34 — an empty list, which `IN` matches nothing and `NOT IN` all; `undefined` where none is spelled. */
    emptyList: string | undefined
    /**
     * 47.34 — a list longer than one slot per value, bound as one value: what its values are, read
     * once per shape (`''` where it says nothing), its text, and the value bound.
     */
    listType: (
        list: readonly unknown[],
        refuse: (reason: string) => never,
    ) => string
    longList: (param: string, type: string) => string
    longValue: (
        list: readonly unknown[],
        refuse: (reason: string) => never,
    ) => unknown
    /** 47.39 — the placeholder a `JSON` column's value is bound by, bound as its JSON text. */
    json: (param: string) => string
    /** 47.38 — whether a `BOOLEAN` or `JSON` column reads as its storage, and abide decodes it. */
    decodes: boolean
    /** 47.37 — the statement answering a table's columns as `name`, `type` and `pk`, its place in the key from 1. */
    columns: (table: string) => string
    /** 58.2 — the type of a number a log in SQL keeps: its entries' numbers and their times. */
    number: string
    /**
     * 58.2 — the statement holding the appends to the log `key` names one at a time until the
     * transaction ends, or `undefined` where the database writes one transaction at a time anyway.
     */
    lock: ((key: string) => string) | undefined
    /** 47.23 — the statements making a table's triggers, each change appended to its log. */
    triggers: (changes: ChangeLog) => string[]
}

export const SQLITE: Dialect = {
    system: 'sqlite',
    param: () => '?',
    numbered: (at) => `?${at}`,
    distinct: 'IS NOT',
    greatest: 'MAX',
    never: '0',
    always: '1',
    emptyList: '(SELECT NULL WHERE 0)',
    listType: () => '',
    // A long list is its JSON, read back by `json_each`: never past the count of values SQLite binds.
    longList: (param) => `(SELECT value FROM json_each(${param}))`,
    longValue: jsonOf,
    json: (param) => param,
    decodes: true,
    columns: (table) => `PRAGMA table_info(${table})`,
    number: 'INTEGER',
    // SQLite writes one transaction at a time.
    lock: undefined,
    triggers: ({ table, log, columns, every, next }) => {
        const objectOf = (side: 'NEW' | 'OLD'): string => {
            const pairs: string[] = []
            for (const column of columns)
                pairs.push(`'${column}', ${side}."${column}"`)
            return `json_object(${pairs.join(', ')})`
        }
        const sides = (side: 'NEW' | 'OLD'): string =>
            every.map((column) => `${side}."${column}"`).join(', ')
        const changing = `WHEN (${sides('NEW')}) IS NOT (${sides('OLD')})`
        const now = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)"
        const statements: string[] = []
        for (const [op, event, when, row, previous] of [
            ['insert', 'INSERT', '', objectOf('NEW'), 'NULL'],
            ['update', 'UPDATE', changing, objectOf('NEW'), objectOf('OLD')],
            ['delete', 'DELETE', '', 'NULL', objectOf('OLD')],
        ] as const) {
            statements.push(`DROP TRIGGER IF EXISTS ${log}_${table}_${op}`)
            statements.push(
                `CREATE TRIGGER ${log}_${table}_${op} AFTER ${event} ON ${table} ${when} BEGIN INSERT INTO ${log}_log (log, seq, at, key, entry) VALUES ('${table}', ${next}, ${now}, NULL, json_object('op', '${op}', 'row', ${row}, 'previous', ${previous})); END`,
            )
        }
        return statements
    },
}

/** A long list as the JSON array `json_each` reads: booleans as SQLite's 1 and 0, bigints exactly. */
function jsonOf(
    list: readonly unknown[],
    refuse: (reason: string) => never,
): string {
    let text = '['
    for (let at = 0; at < list.length; at += 1) {
        const each = list[at]
        if (at > 0) text += ','
        if (each === null) text += 'null'
        else if (typeof each === 'string') text += JSON.stringify(each)
        else if (typeof each === 'number' && Number.isFinite(each))
            text += String(each)
        else if (typeof each === 'bigint') text += each.toString()
        else if (typeof each === 'boolean') text += each ? '1' : '0'
        else if (Array.isArray(each))
            refuse('a list inside a list, which binds as no value')
        else
            refuse(
                `a list of more than ${SLOTTED_AT_MOST} holding ${Bun.inspect(each)}, which JSON cannot carry`,
            )
    }
    return `${text}]`
}

/** What runs a body: once per database handle, its dialect and whether a transaction is open on it. */
export type Driver = {
    dialect: Dialect
    /**
     * The database the driver runs on, the same for each transaction on it: what a description, a
     * statement or a log made on it is kept by.
     */
    root: object
    inTransaction: () => boolean
    run: <T>(body: Body<T>) => T | Promise<T>
}

/** The rows `text` answers, `values` bound in order. */
export function* all<Answer = Row>(
    text: string,
    values: readonly unknown[] = [],
): Generator<Step, Answer[], unknown> {
    return (yield { op: 'all', text, values }) as Answer[]
}

/** The first row `text` answers, or `undefined`. */
export function* first<Answer = Row>(
    text: string,
    values: readonly unknown[] = [],
): Generator<Step, Answer | undefined, unknown> {
    const rows = (yield { op: 'all', text, values }) as Answer[]
    return rows[0]
}

/** How many rows `text` wrote. */
export function* run(
    text: string,
    values: readonly unknown[] = [],
): Generator<Step, number, unknown> {
    return (yield { op: 'run', text, values }) as number
}

/** `text` run as it is, bound nothing: a statement of DDL, or several. */
export function* exec(text: string): Generator<Step, void, unknown> {
    yield { op: 'exec', text }
}

/** 47.38 — the columns `text` reads and the type each declares, where the driver can say. */
export function* declared(
    text: string,
): Generator<Step, Declared | undefined, unknown> {
    return (yield { op: 'declared', text }) as Declared | undefined
}

/** `body` in one transaction: committed where it returns, rolled back where it throws. */
export function* transaction<T>(
    body: () => Body<T>,
): Generator<Step, T, unknown> {
    return (yield { op: 'transaction', body }) as T
}

/** `next` of `value`, at once where it is a value and once it settles where it is a promise. */
export function chain<T, U>(
    value: T | Promise<T>,
    next: (settled: T) => U | Promise<U>,
): U | Promise<U> {
    return value instanceof Promise ? value.then(next) : next(value)
}

/** What `table`, `sql` and a log in SQL are handed: a database, or what opens one. */
export type Handle = Database | SQL

/** A database as a body reaches it: a handle or a driver, or what answers one at each use. */
export type Reachable =
    Handle | Driver | (() => Handle | Driver | Promise<Handle | Driver>)

/** `database` as a function answering its driver: an opener's, called at each use, or the one. */
export function acquirerOf(
    database: Reachable,
): () => Driver | Promise<Driver> {
    // A `Bun.SQL` is a function too: the tag its queries are written with.
    if (typeof database !== 'function' || database instanceof SQL) {
        const driver = driverOf(database)
        return () => driver
    }
    const driving = (
        database as {
            [DRIVING]?: (() => Driver | Promise<Driver>) | undefined
        }
    )[DRIVING]
    if (driving !== undefined) return driving
    const opener = database as () => Handle | Driver | Promise<Handle | Driver>
    return () => chain(opener(), driverOf)
}

const SQLITE_DRIVERS = new WeakMap<Database, Driver>()

/** Every driver made, so one handed back where a handle is is told from it. */
const DRIVERS = new WeakSet<object>()

/** `driver`, known as one where a handle could be handed. */
export function known(driver: Driver): Driver {
    DRIVERS.add(driver)
    return driver
}

/** The driver of `handle`: a `bun:sqlite` `Database`, a `Bun.SQL` over Postgres, or a driver already. */
export function driverOf(handle: Handle | Driver): Driver {
    if (DRIVERS.has(handle)) return handle as Driver
    if (handle instanceof SQL) return postgresDriverOf(handle)
    if (!(handle instanceof Database))
        throw new Error(
            `abide: ${Bun.inspect(handle)} is not a database a table or sql reads.`,
        )
    let driver = SQLITE_DRIVERS.get(handle)
    if (driver === undefined) {
        driver = known(sqliteDriver(handle))
        SQLITE_DRIVERS.set(handle, driver)
    }
    return driver
}

function sqliteDriver(db: Database): Driver {
    // 47.29, 47.34 — one statement per text: a call site's shapes, and a table's, each prepared once.
    const statements = new Map<string, Statement>()
    const statementOf = (text: string): Statement => {
        let statement = statements.get(text)
        if (statement === undefined) {
            statement = db.prepare(text)
            statements.set(text, statement)
        }
        return statement
    }
    const answer = (step: Step): unknown => {
        switch (step.op) {
            case 'all':
                return statementOf(step.text).all(...(step.values as never[]))
            case 'run':
                return statementOf(step.text).run(...(step.values as never[]))
                    .changes
            case 'exec':
                db.run(step.text)
                return undefined
            case 'declared': {
                const statement = statementOf(step.text)
                return {
                    names: statement.columnNames,
                    types: statement.declaredTypes,
                }
            }
            case 'transaction':
                return db.transaction(() => runSync(step.body()))()
        }
    }
    const runSync = <T>(body: Body<T>): T => {
        let input: unknown
        let failed = false
        for (;;) {
            const step = failed ? body.throw(input) : body.next(input)
            if (step.done === true) return step.value
            try {
                input = answer(step.value)
                failed = false
            } catch (error) {
                input = error
                failed = true
            }
        }
    }
    return {
        dialect: SQLITE,
        root: db,
        inTransaction: () => db.inTransaction,
        // A STATEMENT PREPARED BEFORE `close` STILL ANSWERS after it, from what it read last, where
        // `prepare` throws: so each body asks first whether the database is open — `inTransaction`
        // throws where it is not — and a body runs to its end before anything else can close it.
        run: (body) => {
            void db.inTransaction
            return runSync(body)
        },
    }
}

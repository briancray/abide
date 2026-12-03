// ONE BODY, TWO RUNNERS. What `table`, `sql` and a log in SQL do is written once, as a generator
// yielding each statement it runs; the database's driver answers each yield. `bun:sqlite` answers at
// once, so a SQLite body runs to its end inside the call and the call answers a value; `Bun.SQL`
// answers a promise, so a Postgres body is awaited step by step and the call answers a promise. The
// generator is the only cost the synchronous side pays for sharing the body: ~25 ns a call, against
// a statement's microseconds.
//
// What differs between the two is SQL TEXT, and it lives in the `Dialect` each driver carries.

import { Database, type Statement } from 'bun:sqlite'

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
    /** 47.34 — a list longer than `boundList` slots, bound as one value: its JSON. */
    jsonList: (param: string) => string
    /** 47.38 — whether a `BOOLEAN` or `JSON` column reads as its storage, and abide decodes it. */
    decodes: boolean
    /** 47.37 — the statement answering a table's columns as `name`, `type` and `pk`, its place in the key from 1. */
    columns: (table: string) => string
}

export const SQLITE: Dialect = {
    system: 'sqlite',
    param: () => '?',
    numbered: (at) => `?${at}`,
    distinct: 'IS NOT',
    greatest: 'MAX',
    never: '0',
    always: '1',
    jsonList: (param) => `(SELECT value FROM json_each(${param}))`,
    decodes: true,
    columns: (table) => `PRAGMA table_info(${table})`,
}

/** What runs a body: once per database handle, its dialect and whether a transaction is open on it. */
export type Driver = {
    dialect: Dialect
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
export type Handle = Database

/** A database as a body reaches it: a handle or a driver, or what answers one at each use. */
export type Reachable =
    Handle | Driver | (() => Handle | Driver | Promise<Handle | Driver>)

/** `database` as a function answering its driver: an opener's, called at each use, or the one. */
export function acquirerOf(
    database: Reachable,
): () => Driver | Promise<Driver> {
    if (typeof database !== 'function') {
        const driver = driverOf(database)
        return () => driver
    }
    return () => chain(database(), driverOf)
}

const SQLITE_DRIVERS = new WeakMap<Database, Driver>()

/** Every driver made, so one handed back where a handle is is told from it. */
const DRIVERS = new WeakSet<object>()

/** The driver of `handle`: a `bun:sqlite` `Database`, or a driver already. */
export function driverOf(handle: Handle | Driver): Driver {
    if (DRIVERS.has(handle)) return handle as Driver
    if (!(handle instanceof Database))
        throw new Error(
            `abide: ${Bun.inspect(handle)} is not a database a table or sql reads.`,
        )
    let driver = SQLITE_DRIVERS.get(handle)
    if (driver === undefined) {
        driver = sqliteDriver(handle)
        SQLITE_DRIVERS.set(handle, driver)
        DRIVERS.add(driver)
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

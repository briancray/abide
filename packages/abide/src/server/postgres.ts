// POSTGRES, OVER `Bun.SQL`. The same bodies `table`, `sql` and a log in SQL run on SQLite, answered a
// statement at a time over the wire: each call answers a promise. What Postgres spells differently is
// its `Dialect` here; what it does differently is three things.
//
// ITS WRITERS RUN AT ONCE. SQLite writes one transaction at a time, so a log's next number read and
// written in one transaction is never another's; Postgres lets two transactions read the same last
// number, so every append to a log — the triggers' and a ledger's — first takes the log's advisory
// lock, held until its transaction ends (47.74).
//
// ITS NUMBERS COME BACK AS TEXT where they are `bigint`, as `Bun.SQL` reads them, so a log keeps its
// numbers and times as `DOUBLE PRECISION`, exact to 2^53.
//
// ITS PARAMETERS ARE TYPED. An empty list has no type for `IN` to compare by, so `sql` refuses one,
// and a long list is bound as an array of the type its values are.

import type { SQL, TransactionSQL } from 'bun'

import { SLOTTED_AT_MOST } from './SLOTTED_AT_MOST.ts'
import {
    type Body,
    type Dialect,
    type Driver,
    known,
    type Step,
} from './sqlBody.ts'

/** The quote a trigger function's body is written between: no name abide writes holds it. */
const BODY = '$abide$'

export const POSTGRES: Dialect = {
    system: 'postgresql',
    param: (at) => `$${at}`,
    numbered: (at) => `$${at}`,
    distinct: 'IS DISTINCT FROM',
    greatest: 'GREATEST',
    never: 'FALSE',
    always: 'TRUE',
    emptyList: undefined,
    listType: arrayTypeOf,
    longList: (param, type) => `(SELECT unnest(${param}::${type}[]))`,
    longValue: (list) => list,
    // Read as text and parsed: bound as it is, `Bun.SQL` sends a number where `jsonb` wants JSON.
    json: (param) => `${param}::text::jsonb`,
    decodes: false,
    // Unquoted, Postgres folds a name to lower case, as every statement abide writes leaves it.
    columns: (table) =>
        `SELECT c.column_name AS name, c.data_type AS type, COALESCE((SELECT k.ordinal_position FROM information_schema.table_constraints t JOIN information_schema.key_column_usage k ON k.constraint_name = t.constraint_name AND k.table_schema = t.table_schema WHERE t.constraint_type = 'PRIMARY KEY' AND t.table_name = c.table_name AND t.table_schema = c.table_schema AND k.column_name = c.column_name), 0) AS pk FROM information_schema.columns c WHERE c.table_name = lower('${table}') AND c.table_schema = current_schema() ORDER BY c.ordinal_position`,
    number: 'DOUBLE PRECISION',
    lock: (key) => `SELECT pg_advisory_xact_lock(hashtext(${key}))`,
    triggers: ({ table, log, columns, next }) => {
        const objectOf = (side: 'NEW' | 'OLD'): string => {
            const pairs: string[] = []
            for (const column of columns)
                pairs.push(`'${column}', ${side}."${column}"`)
            return `jsonb_build_object(${pairs.join(', ')})`
        }
        const change = `${log}_${table}_change`
        const row = `CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE ${objectOf('NEW')} END`
        const previous = `CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE ${objectOf('OLD')} END`
        const statements = [
            `CREATE OR REPLACE FUNCTION ${change}() RETURNS trigger LANGUAGE plpgsql AS ${BODY} BEGIN PERFORM pg_advisory_xact_lock(hashtext('${log}:${table}')); INSERT INTO ${log}_log (log, seq, at, key, entry) VALUES ('${table}', ${next}, floor(extract(epoch FROM clock_timestamp()) * 1000), NULL, jsonb_build_object('op', lower(TG_OP), 'row', ${row}, 'previous', ${previous})::text); RETURN NULL; END ${BODY}`,
        ]
        for (const [op, event, when] of [
            ['insert', 'INSERT', ''],
            // 47.53 — an update leaving every column as it was is no change.
            ['update', 'UPDATE', 'WHEN (OLD.* IS DISTINCT FROM NEW.*)'],
            ['delete', 'DELETE', ''],
        ] as const) {
            statements.push(
                `DROP TRIGGER IF EXISTS ${log}_${table}_${op} ON ${table}`,
            )
            statements.push(
                `CREATE TRIGGER ${log}_${table}_${op} AFTER ${event} ON ${table} FOR EACH ROW ${when} EXECUTE FUNCTION ${change}()`,
            )
        }
        return statements
    },
}

/**
 * 47.34 — the array type a long list is bound as: its values' one type, an integer and a fraction
 * both `double precision`. A list of more than one type, or of a value no array holds, is refused.
 */
function arrayTypeOf(
    list: readonly unknown[],
    refuse: (reason: string) => never,
): string {
    let type = ''
    for (const each of list) {
        if (each === null) continue
        let one: string
        if (typeof each === 'string') one = 'text'
        else if (typeof each === 'boolean') one = 'boolean'
        else if (typeof each === 'bigint') one = 'bigint'
        else if (typeof each === 'number' && Number.isFinite(each))
            one = Number.isInteger(each) ? 'bigint' : 'double precision'
        else if (Array.isArray(each))
            return refuse('a list inside a list, which binds as no value')
        else
            return refuse(
                `a list of more than ${SLOTTED_AT_MOST} holding ${Bun.inspect(each)}, which no array of one type holds`,
            )
        if (type === '' || type === one) type = one
        else if (
            (type === 'bigint' || type === 'double precision') &&
            (one === 'bigint' || one === 'double precision')
        )
            type = 'double precision'
        else
            return refuse(
                `a list of more than ${SLOTTED_AT_MOST} holding values of more than one type`,
            )
    }
    return type === '' ? 'text' : type
}

const DRIVERS = new WeakMap<SQL, Driver>()

/** The driver of `sql`: a pool's, made once, or a transaction's or a savepoint's on `root`'s pool. */
export function postgresDriverOf(
    sql: SQL,
    root: SQL = sql,
    inTransaction = false,
): Driver {
    let driver = DRIVERS.get(sql)
    if (driver === undefined) {
        driver = known(postgresDriver(sql, root, inTransaction))
        DRIVERS.set(sql, driver)
    }
    return driver
}

function postgresDriver(sql: SQL, root: SQL, inTransaction: boolean): Driver {
    const answer = async (step: Step): Promise<unknown> => {
        switch (step.op) {
            case 'all':
                return await sql.unsafe(step.text, step.values as unknown[])
            case 'run':
                return (await sql.unsafe(step.text, step.values as unknown[]))
                    .count
            case 'exec':
                await sql.unsafe(step.text)
                return undefined
            // 47.38 — Postgres reads a column as its type: nothing is left to decode.
            case 'declared':
                return undefined
            case 'transaction': {
                const body = step.body
                // A transaction inside one is a savepoint, as `bun:sqlite` nests them.
                return inTransaction
                    ? await (sql as TransactionSQL).savepoint((savepoint) =>
                          postgresDriverOf(savepoint, root, true).run(body()),
                      )
                    : await sql.begin((transaction) =>
                          postgresDriverOf(transaction, root, true).run(body()),
                      )
            }
        }
    }
    const run = async <T>(body: Body<T>): Promise<T> => {
        let input: unknown
        let failed = false
        for (;;) {
            const step = failed ? body.throw(input) : body.next(input)
            if (step.done === true) return step.value
            try {
                input = await answer(step.value)
                failed = false
            } catch (error) {
                input = error
                failed = true
            }
        }
    }
    return {
        dialect: POSTGRES,
        root,
        inTransaction: () => inTransaction,
        run,
    }
}

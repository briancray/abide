// 47.29 — SQL AS A TAG.
//
// A statement is written once per call site: the strings of a tagged template are one array for as
// long as the module lives, so the array is the key of the statement prepared for it, and every
// value interpolated is a parameter bound to it — never text. An array interpolated is a list of
// them (47.34), its slots rounded so a call site prepares one statement per power of two of each
// list's length, and a long list one value whatever its length (`boundList`).
//
// 47.38 — A ROW READ AS ITS COLUMNS ARE DECLARED: a column the statement reads straight from a table
// declared `BOOLEAN` or `JSON` is decoded, and a statement reading none such pays nothing for it.
//
// A QUERY AND NOTHING ELSE: a statement tracks nothing, as a table called tracks nothing (47.48), so
// what reads one is refreshed by the tags it declares, refreshed by whoever writes.

import type { SQLQueryBindings } from 'bun:sqlite'

import { isPlainData } from '#shared/isPlainData.ts'

import { bindList, boundCount, listShape, listText } from './boundList.ts'
import { codecOf, type CodedColumn, decodeRows } from './columnCodec.ts'
import { ranAsSpan, rowCount } from './ranAsSpan.ts'
import {
    all,
    type Answer,
    type Answered,
    chain,
    type Declared,
    declared,
    type Dialect,
    type Driver,
} from './sqlBody.ts'

/** The tag an opener's `sql` is: rows, typed as the caller says they are, as its database answers them. */
export type Sql<Mode extends Answer = 'sync'> = <Row = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: SqlValue[]
) => Answered<Mode, Row[]>

/** 47.29, 47.34, 47.50 — what `sql` binds: a value, a list of them, or a plain object as its JSON. */
type SqlValue =
    | SQLQueryBindings
    | readonly SQLQueryBindings[]
    // An interface carries no index signature, so a record type would refuse one; `object` admits it.
    | object

/** A call site's statement text, and the columns of its rows it decodes. */
type Prepared = { text: string; coded: CodedColumn[] }

/**
 * 47.29, 47.34 — what each call site's statement is on each database, per the slots of the lists
 * handed it (`''` where it is handed none).
 */
const PREPARED = new WeakMap<
    TemplateStringsArray,
    WeakMap<object, Map<string, Prepared>>
>()

/** 47.29 — the `sql` tag over the database `acquire` hands back. */
export function sqlOver(acquire: () => Driver | Promise<Driver>): Sql<Answer> {
    return (<Row>(
        strings: TemplateStringsArray,
        ...values: SqlValue[]
    ): Row[] | Promise<Row[]> =>
        chain(acquire(), (driver) =>
            ranOn<Row>(driver, strings, values),
        )) as Sql
}

function ranOn<Row>(
    driver: Driver,
    strings: TemplateStringsArray,
    values: readonly SqlValue[],
): Row[] | Promise<Row[]> {
    let perDatabase = PREPARED.get(strings)
    if (perDatabase === undefined) {
        perDatabase = new WeakMap()
        PREPARED.set(strings, perDatabase)
    }
    let perShape = perDatabase.get(driver.root)
    if (perShape === undefined) {
        perShape = new Map()
        perDatabase.set(driver.root, perShape)
    }
    // The common call is handed no list, and pays one walk of its values to know it.
    let shape = ''
    for (let at = 0; at < values.length; at += 1) {
        const value = values[at]
        if (Array.isArray(value))
            shape += `${at}:${listShape(driver.dialect, value, refused)},`
        // 47.50 — a plain object is bound as its JSON text.
        else if (isPlainData(value)) shape += `${at}:json,`
    }
    const prepared = perShape.get(shape)
    const bound =
        shape === '' ? (values as unknown[]) : flattened(driver.dialect, values)
    if (prepared !== undefined) return ranOver(driver, prepared, bound)
    const text = textOf(driver.dialect, strings, values)
    return chain(
        driver.dialect.decodes ? driver.run(declared(text)) : undefined,
        (columns) => {
            const made = { text, coded: codedOf(columns) }
            perShape.set(shape, made)
            return ranOver<Row>(driver, made, bound)
        },
    )
}

/** 47.54 — the statement run as a span, its coded columns decoded (47.38). */
function ranOver<Row>(
    driver: Driver,
    { text, coded }: Prepared,
    bound: readonly unknown[],
): Row[] | Promise<Row[]> {
    return ranAsSpan(driver.dialect, text, rowCount, () =>
        chain(driver.run(all<Row>(text, bound)), (rows) =>
            decodeRows(rows, coded),
        ),
    )
}

/** 47.38 — the columns a statement reads straight from a column declared `BOOLEAN` or `JSON`. */
function codedOf(columns: Declared | undefined): CodedColumn[] {
    const coded: CodedColumn[] = []
    if (columns === undefined) return coded
    const { names, types } = columns
    for (let at = 0; at < names.length; at += 1) {
        const codec = codecOf(types[at])
        if (codec !== undefined)
            coded.push({ column: names[at] as string, codec })
    }
    return coded
}

/** 47.34 — the statement's text: a placeholder per value, and a list's slots per array. */
function textOf(
    dialect: Dialect,
    strings: TemplateStringsArray,
    values: readonly SqlValue[],
): string {
    let text = strings[0] as string
    let at = 1
    for (let index = 0; index < values.length; index += 1) {
        const value = values[index]
        if (Array.isArray(value)) {
            text += listText(dialect, value, at, refused)
            at += boundCount(value)
        } else {
            text += dialect.param(at)
            at += 1
        }
        text += strings[index + 1] as string
    }
    return text
}

/** 47.34, 47.50 — the values bound: each list's in its place, a plain object as its JSON. */
function flattened(dialect: Dialect, values: readonly SqlValue[]): unknown[] {
    const bound: unknown[] = []
    for (const value of values) {
        if (Array.isArray(value)) bindList(dialect, value, bound, refused)
        else if (isPlainData(value)) bound.push(JSON.stringify(value))
        else bound.push(value)
    }
    return bound
}

function refused(reason: string): never {
    throw new Error(`abide: sql was handed ${reason}. RULEBOOK 47.34.`)
}

// 16.125 — A TABLE'S MATCH, TYPED FOR THE TEXT A QUERY CARRIES. Each column's declared type names the
// JSON type its values read as (47.37), and its match (47.33) is that value, `null`, a list of them or
// comparisons of one: the document is what 19.7 coerces `?amount=100&active=true` by, and `validate`
// refuses what would not coerce. Built here, beside the column types, and handed to the table's `rpc`
// on its brand — so no page `wire` reaches carries it (19.13).

import { isPlainData } from '#shared/isPlainData.ts'
import { isRecord } from '#shared/isRecord.ts'
import type { StandardSchemaV1 } from '#shared/Schema.ts'

import type { ColumnCodec } from './columnCodec.ts'
import { COMPARISONS } from './COMPARISONS.ts'
import { chain } from './sqlBody.ts'

/** The JSON types a column's match values read as, in the order 19.7 tries them. */
type Scalars = readonly ('number' | 'string' | 'boolean')[]

/** A column whose declared type says nothing of its values: text stays text, and any value matches. */
const UNTYPED: Scalars = ['string', 'number', 'boolean']

/** What a column's match spells its values in, and the document 19.7 reads it by. */
export type MatchColumns = {
    scalars: Map<string, Scalars>
    document: { type: 'object'; properties: Record<string, object> }
}

/**
 * 47.37 — the JSON types `declared` reads a match value as: its codec's, else SQLite's affinity's —
 * a number where it is INTEGER or REAL, text where it is TEXT, and a number or text where it is
 * NUMERIC, which a `DATETIME` written as text is. A `JSON` or a `BLOB` column, or none, is untyped.
 */
export function scalarsOf(
    declared: string,
    codec: ColumnCodec | undefined,
): Scalars {
    if (codec === 'boolean') return ['boolean']
    if (codec === 'json') return UNTYPED
    const type = declared.toUpperCase()
    if (type.includes('INT')) return ['number']
    if (type.includes('CHAR') || type.includes('CLOB') || type.includes('TEXT'))
        return ['string']
    if (type.includes('BLOB') || type.trim() === '') return UNTYPED
    if (type.includes('REAL') || type.includes('FLOA') || type.includes('DOUB'))
        return ['number']
    return ['number', 'string']
}

/** 47.33 — a column's match as a JSON Schema: `null` first, so `?closed=null` reads as NULL. */
export function matchDocument(scalars: Scalars): object {
    const one = { type: [...scalars] }
    const nullable = { type: ['null', ...scalars] }
    return {
        type: ['null', ...scalars, 'array', 'object'],
        items: nullable,
        properties: {
            gt: one,
            gte: one,
            lt: one,
            lte: one,
            ne: nullable,
            like: { type: 'string' },
        },
        additionalProperties: false,
    }
}

/**
 * 16.125 — the `args` gate a table's `rpc` reads its `GET` by: the columns `described` answers, read
 * at each ask, so the table is reached when the first call is rather than as it is declared. A
 * column it does not have is left to the table (47.32) and to `columns` (16.118).
 */
export function matchGate(
    described: () => MatchColumns | Promise<MatchColumns>,
): StandardSchemaV1<Record<string, unknown> | undefined> & {
    '~standard': { jsonSchema: { input: () => unknown } }
} {
    return {
        '~standard': {
            version: 1,
            vendor: 'abide',
            validate: (value) => {
                if (value === undefined) return { value }
                if (!isRecord(value))
                    return {
                        issues: [
                            {
                                message: "a table's match names its columns",
                                path: [],
                            },
                        ],
                    }
                return chain(described(), ({ scalars }) => {
                    const issues: { message: string; path: string[] }[] = []
                    for (const column in value) {
                        const types = scalars.get(column)
                        if (types === undefined) continue
                        const problem = matchProblem(
                            column,
                            value[column],
                            types,
                        )
                        if (problem !== undefined)
                            issues.push({ message: problem, path: [column] })
                    }
                    return issues.length === 0 ? { value } : { issues }
                })
            },
            jsonSchema: {
                input: () => chain(described(), (columns) => columns.document),
            },
        },
    }
}

/** What is wrong with `match` on `column`, or `undefined` where it is a match 47.33 reads. */
function matchProblem(
    column: string,
    match: unknown,
    types: Scalars,
): string | undefined {
    if (match === undefined || match === null) return undefined
    if (Array.isArray(match)) {
        for (const each of match)
            if (each !== null && !isOneOf(each, types))
                return spelling(column, types)
        return undefined
    }
    if (!isPlainData(match))
        return isOneOf(match, types) ? undefined : spelling(column, types)
    for (const comparison in match) {
        const bound = (match as Record<string, unknown>)[comparison]
        if (COMPARISONS[comparison] === undefined)
            return `${comparison} is none of gt, gte, lt, lte, ne, like`
        if (bound === undefined) continue
        if (comparison === 'like') {
            if (typeof bound !== 'string') return 'like is text'
        } else if (bound === null) {
            if (comparison !== 'ne')
                return `${comparison} compares to null, which orders nothing`
        } else if (!isOneOf(bound, types)) return spelling(column, types)
    }
    return undefined
}

/**
 * Whether `value` is one of `types`, or a value no query spells — a `Uint8Array` for a `BLOB` — which
 * the table binds as it is given.
 */
function isOneOf(value: unknown, types: Scalars): boolean {
    const type = typeof value
    if (type === 'object') return !isPlainData(value)
    if (type === 'bigint') return types.includes('number')
    if (type === 'number')
        return Number.isFinite(value) && types.includes('number')
    return (type === 'string' || type === 'boolean') && types.includes(type)
}

const NAMED = { number: 'a number', string: 'text', boolean: 'true or false' }

function spelling(column: string, types: Scalars): string {
    const named =
        types === UNTYPED
            ? 'a value'
            : types.map((type) => NAMED[type]).join(' or ')
    return `a match on ${column} is ${named}, null, a list of them, or comparisons of one`
}

// TEXT AS ARGS: what a form or a query carries, every member a string or a list of them, made into the
// args a handler's schema reads — a name given more than once a list, and each member coerced to the
// type the schema's document declares (19.7). One reading on both sides, so a `form` checks in the
// browser exactly the args a server would have read off the same fields posted (19.28).

import { isRecord } from './isRecord.ts'
import { numberFromText } from './numberFromText.ts'
import { parsedJson } from './parsedJson.ts'
import { putOwn } from './putOwn.ts'
import { bareName } from './queryText.ts'

/** The part of a JSON Schema document coercion reads: each member's declared types. */
export type Document = {
    type?: string | string[] | undefined
    properties?: Record<string, Document> | undefined
    items?: Document | undefined
    format?: string | undefined
    anyOf?: Document[] | undefined
}

/**
 * The text args, each member coerced to the type `document` declares.
 *
 * `URLSearchParams` reads `rpcRequest`'s empty list, a bare name, as `''` — the same as `tags=`, the
 * list `['']` — so a declared array tells the two apart by `query`. A text member keeps the `''`.
 */
export function coerceArgs(
    args: Record<string, string | string[]> | undefined,
    document: Document | undefined,
    query: string,
): unknown {
    if (args === undefined || document?.properties === undefined) return args
    const coerced: Record<string, unknown> = {}
    for (const [name, text] of Object.entries(args)) {
        const member = document.properties[name]
        if (member === undefined) putOwn(coerced, name, text)
        else if (
            text === '' &&
            typesOf(member).includes('array') &&
            `&${query.slice(1)}&`.includes(`&${bareName(name)}&`)
        )
            putOwn(coerced, name, [])
        else if (text === '' && blankIsAbsent(member)) {
            // 19.30 — an optional number left blank is not the text `''`.
            if (typesOf(member).includes('null')) putOwn(coerced, name, null)
        } else putOwn(coerced, name, coerceMember(text, member))
    }
    return coerced
}

/**
 * Whether a blank text reads as no value: the member declares types, and neither `string` nor a list
 * is one — `tags=` is the list `['']` (30.28).
 */
function blankIsAbsent(member: Document): boolean {
    const types = typesOf(member)
    // 19.32 — no date is spelled blank.
    if (isDated(member)) return true
    return (
        types.length > 0 &&
        !types.includes('string') &&
        !types.includes('array')
    )
}

/** The JSON types a text reads as one value of. */
const SCALARS = new Set(['string', 'number', 'integer', 'boolean', 'null'])

/** 19.32 — whether a member is a `Date`, alone or beside `null`: the one union text is coerced for. */
function isDated(member: Document): boolean {
    if (member.format === 'date-time') return true
    return (
        member.anyOf?.length === 2 &&
        member.anyOf.some((arm) => arm.format === 'date-time') &&
        member.anyOf.some((arm) => arm.type === 'null')
    )
}

function typesOf(member: Document): string[] {
    if (member.anyOf !== undefined) return unionTypes(member.anyOf)
    if (member.type === undefined) return []
    return Array.isArray(member.type) ? member.type : [member.type]
}

function coerceMember(text: string | string[], member: Document): unknown {
    const types = typesOf(member)
    // 19.27 — a record, or a list of records or lists, came as one JSON text (30.28).
    if (typeof text === 'string') {
        if (types.includes('object')) {
            const parsed = parsedJson(text)
            if (isRecord(parsed)) return parsed
        }
        // A list whose items are undeclared came as JSON only where it held a structure.
        const undeclared = member.items === undefined
        if (types.includes('array') && (undeclared || holdsStructure(member))) {
            const parsed = parsedJson(text)
            if (
                Array.isArray(parsed) &&
                (!undeclared || parsed.some(isStructure))
            )
                return parsed
        }
    }
    // 19.31 — one given once is the value where a value is declared beside the list, so `?stage=won`
    // reads as the args `{ stage: 'won' }` a call sends, rather than a list naming another entry.
    if (
        types.includes('array') &&
        !Array.isArray(text) &&
        types.some((type) => SCALARS.has(type))
    )
        return coerceScalar(text, member)
    // A list is its member repeated, and one given once still answers a declared array.
    if (types.includes('array')) {
        const items = Array.isArray(text) ? text : [text]
        const item = member.items
        return item === undefined
            ? items
            : items.map((each) => coerceScalar(each, item))
    }
    if (Array.isArray(text)) return text
    return coerceScalar(text, member)
}

/**
 * The JSON types a union's arms declare, each once, `string` last: every text is one, so a text is read as
 * any other kind first that it spells.
 */
function unionTypes(arms: Document[]): string[] {
    const types: string[] = []
    for (const arm of arms)
        for (const type of typesOf(arm))
            if (!types.includes(type)) types.push(type)
    const text = types.indexOf('string')
    if (text !== -1) types.push(...types.splice(text, 1))
    return types
}

/** Whether a declared list holds records or lists, and so came as one JSON text rather than repeated. */
function holdsStructure(member: Document): boolean {
    const items = member.items as Document
    for (const arm of items.anyOf ?? [items]) {
        const types = typesOf(arm)
        if (types.includes('object') || types.includes('array')) return true
    }
    return false
}

/** Whether a list's element made the list one JSON text: a record or a list. */
function isStructure(element: unknown): boolean {
    return Array.isArray(element) || isRecord(element)
}

/**
 * The text as the first declared type it reads as, in the order the schema lists them.
 *
 * Text that reads as none stays text, for the schema to refuse.
 */
function coerceScalar(text: string, member: Document): unknown {
    for (const type of typesOf(member)) {
        if (type === 'string') return text
        if (type === 'number' || type === 'integer') {
            const number = numberFromText(text)
            if (number !== undefined) return number
        }
        if (type === 'boolean' && (text === 'true' || text === 'false'))
            return text === 'true'
        if (type === 'null' && text === 'null') return null
    }
    return text
}

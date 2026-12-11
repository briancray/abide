// TEXT AS ARGS: what a form or a query carries, every member a string or a list of them, made into the
// args a handler's schema reads — a name given more than once a list, and each member coerced to the
// type the schema's document declares (19.7). One reading on both sides, so a `form` checks in the
// browser exactly the args a server would have read off the same fields posted (19.28). A union is
// read by its arms as `datedArgs` reads them (`unionArms.ts`) — a member's, and the args' own.

import { isRecord } from './isRecord.ts'
import { numberFromText } from './numberFromText.ts'
import { parsedJson } from './parsedJson.ts'
import { putOwn } from './putOwn.ts'
import { bareName } from './queryText.ts'
import { addArms, isDateTo } from './unionArms.ts'

/** The part of a JSON Schema document coercion reads: each member's declared types. */
export type SchemaDocument = {
    type?: string | string[] | undefined
    properties?: Record<string, SchemaDocument> | undefined
    items?: SchemaDocument | undefined
    format?: string | undefined
    anyOf?: SchemaDocument[] | undefined
}

/**
 * The text args, each member coerced to the type `document` declares.
 *
 * `URLSearchParams` reads `rpcRequest`'s empty list, a bare name, as `''` — the same as `tags=`, the
 * list `['']` — so a declared array tells the two apart by `query`. A text member keeps the `''`.
 */
export function coerceArgs(
    args: Record<string, FormDataEntryValue | FormDataEntryValue[]> | undefined,
    document: SchemaDocument | undefined,
    query: string,
): unknown {
    const properties = document === undefined ? undefined : membersOf(document)
    if (args === undefined || properties === undefined) return args
    const coerced: Record<string, unknown> = {}
    for (const [name, text] of Object.entries(args)) {
        const member = properties[name]
        // 16.128 — a form's file is a `File` already, and no text to read a type from.
        if (member === undefined || isFileEntry(text)) {
            putOwn(coerced, name, text)
            continue
        }
        const reading = readingOf(member)
        if (
            text === '' &&
            reading.types.includes('array') &&
            `&${query.slice(1)}&`.includes(`&${bareName(name)}&`)
        )
            putOwn(coerced, name, [])
        else if (text === '' && reading.blankIsAbsent) {
            // 19.30 — an optional number left blank is not the text `''`.
            if (reading.types.includes('null')) putOwn(coerced, name, null)
        } else
            putOwn(
                coerced,
                name,
                coerceMember(text as string | string[], reading),
            )
    }
    return coerced
}

function isFileEntry(
    entry: FormDataEntryValue | FormDataEntryValue[],
): boolean {
    return Array.isArray(entry)
        ? entry.some((each) => typeof each !== 'string')
        : typeof entry !== 'string'
}

const MEMBERS = new WeakMap<
    SchemaDocument,
    Record<string, SchemaDocument> | undefined
>()

/**
 * The members a document declares: its own `properties`, or, where it is a union, each member as the
 * union of what the arms declaring it declare — so a member one arm declares reads as that arm's.
 */
function membersOf(
    document: SchemaDocument,
): Record<string, SchemaDocument> | undefined {
    if (document.properties !== undefined) return document.properties
    if (document.anyOf === undefined) return undefined
    if (MEMBERS.has(document)) return MEMBERS.get(document)
    const arms: unknown[] = []
    addArms(arms, document)
    let members: Record<string, SchemaDocument> | undefined
    for (const arm of arms) {
        if (!isRecord(arm) || !isRecord(arm.properties)) continue
        members ??= {}
        for (const [name, member] of Object.entries(arm.properties)) {
            const held = Object.hasOwn(members, name)
                ? members[name]
                : undefined
            const declared = member as SchemaDocument
            putOwn(
                members,
                name,
                held === undefined ? declared : { anyOf: [held, declared] },
            )
        }
    }
    MEMBERS.set(document, members)
    return members
}

/** How text is read as one member, out of what its arms declare: worked out once per member of a document. */
type Reading = {
    /** The JSON types declared; a union's each once and `string` last — every text is one, so a text is read as any other kind first that it spells. */
    types: string[]
    /** What a declared list holds: its own `items`, or a union's list arm's. */
    items: SchemaDocument | undefined
    /** Whether that list holds records or lists, and so came as one JSON text rather than repeated. */
    holdsStructure: boolean
    /**
     * Whether a blank text reads as no value: types are declared and neither `string` nor a list is one —
     * `tags=` is the list `['']` (30.28) — or, no list declared, a `Date` is the one arm taking it (19.32).
     */
    blankIsAbsent: boolean
}

const READINGS = new WeakMap<SchemaDocument, Reading>()

/** A member a document writes as `true`: it declares nothing. */
const UNDECLARED: Reading = {
    types: [],
    items: undefined,
    holdsStructure: false,
    blankIsAbsent: false,
}

function readingOf(member: SchemaDocument): Reading {
    if (!isRecord(member)) return UNDECLARED
    let reading = READINGS.get(member)
    if (reading !== undefined) return reading
    const arms: SchemaDocument[] = []
    addArms(arms, member)
    const types: string[] = []
    let items = member.items
    for (const arm of arms) {
        if (!isRecord(arm)) continue
        items ??= arm.items
        if (arm.type === undefined) continue
        for (const type of Array.isArray(arm.type) ? arm.type : [arm.type])
            if (!types.includes(type)) types.push(type)
    }
    const text = types.indexOf('string')
    if (member.anyOf !== undefined && text !== -1)
        types.push(...types.splice(text, 1))
    let holdsStructure = false
    if (items !== undefined) {
        const held = readingOf(items).types
        holdsStructure = held.includes('object') || held.includes('array')
    }
    reading = {
        types,
        items,
        holdsStructure,
        blankIsAbsent:
            !types.includes('array') &&
            (isDateTo(arms, '') ||
                (types.length > 0 && !types.includes('string'))),
    }
    READINGS.set(member, reading)
    return reading
}

/** The JSON types a text reads as one value of. */
const SCALARS = new Set(['string', 'number', 'integer', 'boolean', 'null'])

function coerceMember(text: string | string[], reading: Reading): unknown {
    const { types, items } = reading
    // 19.27 — a record, or a list of records or lists, came as one JSON text (30.28).
    if (typeof text === 'string') {
        if (types.includes('object')) {
            const parsed = parsedJson(text)
            if (isRecord(parsed)) return parsed
        }
        // A list whose items are undeclared came as JSON only where it held a structure.
        const undeclared = items === undefined
        if (types.includes('array') && (undeclared || reading.holdsStructure)) {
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
    ) {
        const one = scalarOf(text, types)
        // Where it spells none of them, it is the list of one it reads as.
        if (one !== undefined) return one.value
    }
    // A list is its member repeated, and one given once still answers a declared array.
    if (types.includes('array')) {
        const texts = Array.isArray(text) ? text : [text]
        if (items === undefined) return texts
        const itemTypes = readingOf(items).types
        return texts.map((each) => coerceScalar(each, itemTypes))
    }
    if (Array.isArray(text)) return text
    return coerceScalar(text, types)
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
function coerceScalar(text: string, types: string[]): unknown {
    const one = scalarOf(text, types)
    return one === undefined ? text : one.value
}

/** The text as the first declared type it reads as, or `undefined` where it reads as none. */
function scalarOf(
    text: string,
    types: string[],
): { value: unknown } | undefined {
    for (const type of types) {
        if (type === 'string') return { value: text }
        if (type === 'number' || type === 'integer') {
            const number = numberFromText(text)
            if (number !== undefined) return { value: number }
        }
        if (type === 'boolean' && (text === 'true' || text === 'false'))
            return { value: text === 'true' }
        if (type === 'null' && text === 'null') return { value: null }
    }
    return undefined
}

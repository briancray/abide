// 19.9 — A HANDLER'S ARGS, AS THE JSON SCHEMA ITS TYPESCRIPT ANNOTATION SAYS, derived at build by
// the checker the build already holds. A URL carries text and a caller outside the process carries
// whatever it likes, so `({ id }: { id: number })` is a promise only the in-process call keeps; this
// is what lets the wire keep it too — coerced (19.7), validated, and published (20.10) with no
// schema written twice.
//
// 19.11 — THE DIALECT IS `validateJson`'s, and a type it cannot say is `{}` — no constraint — rather than a
// guess: a function, a class, a generic still open. Narrower than the type is a refusal an author
// never wrote; wider is the handler's own concern, which is where it was before.

import {
    type Checker,
    type LiteralType,
    SignatureKind,
    SymbolFlags,
    type Type,
    TypeFlags,
    type TypeReference,
    type UnionOrIntersectionType,
} from 'typescript/async'

import type { JsonValue } from '#shared/JsonValue.ts'
import { deepEqual } from '#shared/reactive/deepEqual.ts'

import {
    firstParameterType,
    memberTypeOf,
    unionMembers,
} from './reactiveTypes.ts'

type Schema = { [keyword: string]: JsonValue }

/**
 * What one schema walk remembers: the object types it has answered, and how deep it is.
 *
 * ONE WALK'S MEMORY: each object type walked once, whatever reaches it again, and a depth past which
 * a type is `{}`. An args record is JSON a few levels deep; a type that reaches the DOM or the lib's
 * class graph instead is wide enough to walk for minutes, and widening it is 19.11's answer.
 */
export type Walk<Seen = Map<number, Schema>> = { seen: Seen; depth: number }
/**
 * A schema walk, and which side of the wire it describes: what a caller SENDS, or what a handler
 * ANSWERS (19.21).
 */
type SchemaWalk = Walk & { result: boolean }
/** The depth a walk stops at: an object type this deep or deeper is not walked. */
export const DEEPEST = 8

/**
 * The JSON Schema of a handler's args record, or `undefined` where it takes no record.
 *
 * What the first parameter of the `Rpc`'s call takes, or `undefined` where it takes no record —
 * with each member the handler defaults made optional (19.10).
 */
export async function argsSchemaOf(
    checker: Checker,
    handler: Type,
    defaulted: string[],
): Promise<Schema | undefined> {
    const args = await firstParameterType(checker, handler)
    if (args === undefined) return undefined
    const schema = await schemaOf(checker, args, {
        seen: new Map(),
        depth: 0,
        result: false,
    })
    if (schema.type !== 'object') return undefined
    const required = schema.required as string[] | undefined
    if (required !== undefined && defaulted.length > 0) {
        const kept = required.filter((name) => !defaulted.includes(name))
        if (kept.length > 0) schema.required = kept
        else delete schema.required
    }
    return schema
}

/** 52.131 — the JSON Schema of what a fence drawn from `input` holds, `{}` where its type says nothing. */
export function fenceSchemaOf(checker: Checker, input: Type): Promise<Schema> {
    return schemaOf(checker, input, {
        seen: new Map(),
        depth: 0,
        result: false,
    })
}

/**
 * 11.86 — whether a handler's `Args` are a record and never `undefined`: every member of the union
 * an object. Read off the type rather than the schema, which leaves `undefined` out of a union, and
 * which a declared document takes the place of (19.28).
 */
export async function argsTakeRecord(
    checker: Checker,
    handler: Type,
): Promise<boolean> {
    const args = await firstParameterType(checker, handler)
    if (args === undefined) return false
    for (const member of await unionMembers(args))
        if (
            !(member.flags & (TypeFlags.Object | TypeFlags.Intersection)) ||
            (await primitiveIn(member)) !== undefined
        )
            return false
    return true
}

/**
 * The JSON Schema of what a handler answers, or `undefined` where it says nothing true of it.
 *
 * 19.21 — `value` is what the handler's `Rpc` reads, refusals already out of it. A value that may be
 * nothing answers 204 rather than JSON, and a value the walk can say nothing of — `unknown`, a
 * `Response`, a stream, a class instance — publishes no schema rather than `{}`.
 */
export async function resultSchemaOf(
    checker: Checker,
    value: Type | undefined,
): Promise<Schema | undefined> {
    if (value === undefined || (await holdsUndefined(value))) return undefined
    const schema = await schemaOf(checker, value, {
        seen: new Map(),
        depth: 0,
        result: true,
    })
    return Object.keys(schema).length === 0 ? undefined : schema
}

/**
 * 19.37 — the JSON Schema of each chunk a stream answers, or `undefined` where its type says nothing of
 * one. `value` is what the `Rpc` reads: the list of every chunk (9.6). A chunk of bytes is `binary`, as a
 * `Blob` arg is (19.33).
 */
export async function chunkSchemaOf(
    checker: Checker,
    value: Type | undefined,
): Promise<Schema | undefined> {
    if (value === undefined || !(await checker.isArrayType(value)))
        return undefined
    const [chunk] = await checker.getTypeArguments(value as TypeReference)
    if (chunk !== undefined && (await isBytes(checker, chunk)))
        return { type: 'string', format: 'binary' }
    return resultSchemaOf(checker, chunk)
}

/** 16.115 — a JSON Patch, as a write's `ops` carry it. */
const PATCH_OPS: Schema = {
    type: 'array',
    items: {
        type: 'object',
        properties: {
            op: {
                type: 'string',
                enum: ['add', 'remove', 'replace', 'move', 'copy', 'test'],
            },
            path: { type: 'string' },
            from: { type: 'string' },
            value: {},
        },
        required: ['op', 'path'],
    },
}

/**
 * 19.36 — the JSON Schema of what one write of an `rpc`'s face is sent: `given`, what its `member` was
 * handed, and what stands beside it — a `patch`'s `ops`, an `append`'s `key`.
 *
 * `owner` is a value's or a memo's `set` and `patch`, whose args are the `rpc`'s own ahead of what they
 * write; any other member takes one thing, its first parameter's type. `value` is what the `rpc` reads.
 * An envelope is left open to members it does not name: a route's parameters are laid beside these.
 */
export async function writeSchemaOf(
    checker: Checker,
    rpc: Type,
    member: string,
    owner: boolean,
    value: Type | undefined,
): Promise<Schema | undefined> {
    const walk: SchemaWalk = { seen: new Map(), depth: 0, result: false }
    const taken: (Type | undefined)[] = []
    if (owner) {
        taken.push(await firstParameterType(checker, rpc))
        if (member === 'set') taken.push(value)
    } else {
        const typed = await memberTypeOf(checker, rpc, member)
        if (typed === undefined) return undefined
        taken.push(await firstParameterType(checker, typed))
    }
    const items: Schema[] = []
    let open = false
    let least = 0
    for (const type of taken) {
        const optional = type === undefined || (await holdsUndefined(type))
        // `undefined` ahead of what is written crosses as `null`.
        if (optional && owner) items.push({ type: 'null' })
        if (type === undefined || type.flags & TypeFlags.Undefined) continue
        const schema = await schemaOf(checker, type, walk)
        if (Object.keys(schema).length === 0) open = true
        else items.push(schema)
        if (!optional && !(type.flags & (TypeFlags.Any | TypeFlags.Unknown)))
            least += 1
    }
    // A value or a memo with no args is `set` with the value alone.
    if (owner && member === 'set') least = Math.max(least, 1)
    const given: Schema = {
        type: 'array',
        description: `What \`${member}\` is given, in order.`,
        minItems: least,
        maxItems: taken.length,
    }
    if (!open && items.length > 0)
        given.items =
            items.length === 1 ? (items[0] as Schema) : { anyOf: items }
    const properties: Schema = { given }
    const required: string[] = least > 0 ? ['given'] : []
    if (owner && member === 'patch') {
        properties.ops = PATCH_OPS
        required.push('ops')
    }
    // 58.4 — the key an entry is kept once under.
    if (member === 'append') properties.key = { type: 'string' }
    const schema: Schema = { type: 'object', properties }
    if (required.length > 0) schema.required = required
    return schema
}

async function schemaOf(
    checker: Checker,
    type: Type,
    walk: SchemaWalk,
): Promise<Schema> {
    const flags = type.flags
    if (flags & TypeFlags.String) return { type: 'string' }
    if (flags & TypeFlags.Number) return { type: 'number' }
    if (flags & TypeFlags.Boolean) return { type: 'boolean' }
    if (flags & TypeFlags.Null) return { type: 'null' }
    if (flags & (TypeFlags.StringLiteral | TypeFlags.NumberLiteral))
        return literalsOf([type])
    if (flags & TypeFlags.BooleanLiteral)
        return {
            type: 'boolean',
            const: (type as LiteralType).value as boolean,
        }
    if (flags & TypeFlags.Union)
        return unionOf(checker, type as UnionOrIntersectionType, walk)
    if (!(flags & (TypeFlags.Object | TypeFlags.Intersection))) return {}
    // A BRANDED PRIMITIVE IS ITS PRIMITIVE: the brand is a type's alone, and no value carries it.
    const branded = await primitiveIn(type)
    if (branded !== undefined) return schemaOf(checker, branded, walk)
    // 19.32 — A `Date` CROSSES AS ITS ISO TEXT, and the handler is handed the `Date`. An answer's is text a
    // caller reads, which `unknown` members already say.
    if (!walk.result && (await isDate(checker, type)))
        return { type: 'string', format: 'date-time' }
    // 19.33 — A `Blob` CROSSES AS A FILE PART (16.126), and is handed over as the `File` it was.
    if (!walk.result && (await isBlob(checker, type)))
        return { type: 'string', format: 'binary' }
    // A type reached again — inside itself, or from a second member — answers what it answered, and
    // one still being walked answers `{}`: a recursive type says nothing more the second time.
    const known = walk.seen.get(type.id)
    if (known !== undefined) return known
    if (walk.depth >= DEEPEST) return {}
    const pending: Schema = {}
    walk.seen.set(type.id, pending)
    const inner: SchemaWalk = {
        seen: walk.seen,
        depth: walk.depth + 1,
        result: walk.result,
    }
    // Three questions of one type, asked together rather than one round trip after another.
    const [array, tuple, calls] = await Promise.all([
        checker.isArrayType(type),
        checker.isTupleType(type),
        checker.getSignaturesOfType(type, SignatureKind.Call),
    ])
    let schema: Schema
    if (array) {
        const [item] = await checker.getTypeArguments(type as TypeReference)
        schema =
            item === undefined
                ? { type: 'array' }
                : { type: 'array', items: await schemaOf(checker, item, inner) }
    } else if (tuple) schema = await tupleOf(checker, type, inner)
    else if (calls.length > 0) schema = {}
    else schema = await objectOf(checker, type, inner)
    walk.seen.set(type.id, schema)
    return schema
}

/** Whether `type` is the language's `Date`: named for it, and holding what it alone declares. */
async function isDate(checker: Checker, type: Type): Promise<boolean> {
    // A branded one is an intersection holding it.
    if (type.flags & TypeFlags.Intersection)
        for (const member of await (type as UnionOrIntersectionType).getTypes())
            if (await isDate(checker, member)) return true
    if ((await type.getSymbol())?.name !== 'Date') return false
    for (const member of await checker.getPropertiesOfType(type))
        if (member.name === 'getUTCMilliseconds') return true
    return false
}

/** Whether `type` is the language's `Blob` or `File`: named for one, and holding what a `Blob` declares. */
async function isBlob(checker: Checker, type: Type): Promise<boolean> {
    const name = (await type.getSymbol())?.name
    if (name !== 'Blob' && name !== 'File') return false
    for (const member of await checker.getPropertiesOfType(type))
        if (member.name === 'arrayBuffer') return true
    return false
}

/** Whether `type` is an `ArrayBuffer` or a view of one: each holds its length in bytes. */
async function isBytes(checker: Checker, type: Type): Promise<boolean> {
    if (!(type.flags & TypeFlags.Object)) return false
    const name = (await type.getSymbol())?.name
    if (name !== 'ArrayBuffer' && !name?.endsWith('Array') && name !== 'Buffer')
        return false
    for (const member of await checker.getPropertiesOfType(type))
        if (member.name === 'byteLength') return true
    return false
}

/** The primitive an intersection holds, as `string & { __brand }` does, or `undefined` for a record. */
async function primitiveIn(type: Type): Promise<Type | undefined> {
    if (!(type.flags & TypeFlags.Intersection)) return undefined
    for (const member of await (type as UnionOrIntersectionType).getTypes())
        if (
            !(
                member.flags &
                (TypeFlags.Object |
                    TypeFlags.Intersection |
                    TypeFlags.TypeParameter)
            )
        )
            return member
    return undefined
}

/** A tuple as a list: of what its elements are, where each of them is the same. */
async function tupleOf(
    checker: Checker,
    type: Type,
    walk: SchemaWalk,
): Promise<Schema> {
    let items: Schema | undefined
    for (const element of await checker.getTypeArguments(
        type as TypeReference,
    )) {
        const schema = await schemaOf(checker, element, walk)
        if (items !== undefined && !deepEqual(schema, items))
            return { type: 'array' }
        items = schema
    }
    return items === undefined || Object.keys(items).length === 0
        ? { type: 'array' }
        : { type: 'array', items }
}

async function objectOf(
    checker: Checker,
    type: Type,
    walk: SchemaWalk,
): Promise<Schema> {
    const properties: Schema = {}
    const required: string[] = []
    const members = await checker.getPropertiesOfType(type)
    // Every member's type in one round trip.
    const types = await checker.getTypeOfSymbol(members)
    for (let at = 0; at < members.length; at += 1) {
        const property = members[at] as (typeof members)[number]
        const value = types[at]
        if (value === undefined) continue
        // 19.22 — AN ANSWER WITH A METHOD IS AN INSTANCE, and what `JSON.stringify` makes of one is
        // its own `toJSON`'s or its fields', neither of which its members say.
        if (
            walk.result &&
            (await checker.getSignaturesOfType(value, SignatureKind.Call))
                .length > 0
        )
            return {}
        properties[property.name] = await schemaOf(checker, value, walk)
        // A member JSON can leave out is not required, whether `?` said so or `| undefined` did.
        // 19.22 — an answer's member typed `unknown` may be one, a job's `progress` between runs.
        if (
            (property.flags & SymbolFlags.Optional) === 0 &&
            !(await holdsUndefined(value)) &&
            !(walk.result && value.flags & (TypeFlags.Any | TypeFlags.Unknown))
        )
            required.push(property.name)
    }
    const schema: Schema = { type: 'object', properties }
    if (required.length > 0) schema.required = required
    // 19.18 — A MEMBER THE TYPE DOES NOT DECLARE IS REFUSED, where no index signature declares the
    // rest: a caller outside the process sends whatever it likes, and a body writing its args to a
    // row would write that too. An author who wants the rest declares a schema of their own. 19.22 —
    // an answer is wider than its type wherever the value handed back was.
    if (!walk.result) schema.additionalProperties = false
    let textual = false
    for (const index of await checker.getIndexInfosOfType(type))
        // A key that is text or a number opens the record to its value, and a pattern to any. Text holds
        // every key a number is, so its value is the wider.
        if (index.keyType.flags & (TypeFlags.String | TypeFlags.Number)) {
            if (textual) continue
            textual = (index.keyType.flags & TypeFlags.String) !== 0
            schema.additionalProperties = await schemaOf(
                checker,
                index.valueType,
                walk,
            )
        } else if (!(index.keyType.flags & TypeFlags.ESSymbol)) {
            schema.additionalProperties = true
            break
        }
    return schema
}

/**
 * A union, with what JSON cannot carry dropped: `undefined` is an absent member rather than a value.
 * `true | false` is `boolean`, a run of one kind's literals is an `enum` under that kind's `type` —
 * the `type` is what 19.7 coerces text by — and bare kinds merge into one `type` list.
 */
async function unionOf(
    checker: Checker,
    union: UnionOrIntersectionType,
    walk: SchemaWalk,
): Promise<Schema> {
    const all = await union.getTypes()
    const members: Type[] = []
    const literals: Type[] = []
    let booleans = 0
    for (const member of all) {
        if (member.flags & (TypeFlags.Undefined | TypeFlags.Void)) continue
        if (member.flags & TypeFlags.BooleanLiteral) booleans += 1
        else if (
            member.flags &
            (TypeFlags.StringLiteral | TypeFlags.NumberLiteral)
        )
            literals.push(member)
        else members.push(member)
    }
    const schemas: Schema[] = []
    if (literals.length > 0) schemas.push(...literalGroups(literals))
    if (booleans === 2) schemas.push({ type: 'boolean' })
    else if (booleans === 1)
        for (const member of all)
            if (member.flags & TypeFlags.BooleanLiteral)
                schemas.push({
                    type: 'boolean',
                    const: (member as LiteralType).value as boolean,
                })
    for (const member of members) {
        const schema = await schemaOf(checker, member, walk)
        // An arm that says nothing leaves the union saying nothing.
        if (Object.keys(schema).length === 0) return schema
        schemas.push(schema)
    }
    // `a?: void`: every member is an absent one.
    if (schemas.length === 0) return {}
    if (schemas.length === 1) return schemas[0] as Schema
    const kinds: string[] = []
    for (const schema of schemas) {
        if (Object.keys(schema).length !== 1 || typeof schema.type !== 'string')
            return { anyOf: schemas }
        kinds.push(schema.type)
    }
    return { type: kinds }
}

/** String literals under `string`, number literals under `number`: one `enum` each. */
function literalGroups(literals: Type[]): Schema[] {
    const strings: Type[] = []
    const numbers: Type[] = []
    for (const literal of literals)
        (literal.flags & TypeFlags.StringLiteral ? strings : numbers).push(
            literal,
        )
    const groups: Schema[] = []
    if (strings.length > 0) groups.push(literalsOf(strings))
    if (numbers.length > 0) groups.push(literalsOf(numbers))
    return groups
}

function literalsOf(literals: Type[]): Schema {
    const values: JsonValue[] = []
    for (const literal of literals)
        values.push((literal as LiteralType).value as string | number)
    const kind =
        (literals[0] as Type).flags & TypeFlags.StringLiteral
            ? 'string'
            : 'number'
    return values.length === 1
        ? { type: kind, const: values[0] as JsonValue }
        : { type: kind, enum: values }
}

/** Whether `type` holds `undefined` (or `void`) among its members. */
export async function holdsUndefined(type: Type): Promise<boolean> {
    for (const member of await unionMembers(type))
        if (member.flags & (TypeFlags.Undefined | TypeFlags.Void)) return true
    return false
}

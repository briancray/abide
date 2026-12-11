import { isPlainData } from './isPlainData.ts'
import { putOwn } from './putOwn.ts'
import { canonicalJson } from './reactive/argsContract.ts'

/**
 * A record of members as a query string, leaving out each member spelled as its default is.
 *
 * 30.28 — ONE QUERY-STRING RULE for `rpcRequest`'s args (16.18) and `url`'s `Query`: a member left
 * `undefined` is omitted, a list of primitives is its member repeated, and anything else is its
 * text — `null` included, which 19.7 reads back as `null` where the schema declares it. AN EMPTY LIST
 * IS ITS NAME WITH NO `=`, last, which no text value spells — `tags=` is the one-member list `['']` —
 * so 19.7 reads it back as `[]` rather than losing the member.
 *
 * A STRUCTURED MEMBER IS ITS CANONICAL JSON — a record, or a list holding one or another list — so
 * `{ stage: 'won' }` and `{ stage: 'lost' }` are two addresses, and two keys, where `String()` wrote
 * both `[object Object]` (19.27 reads it back).
 *
 * 30.40 — A DEFAULT IS COMPARED IN THAT SPELLING, so `3` and `'3'` are one value, as they are once
 * the address is read back.
 *
 * 30.50 — HANDED A `separator`, a non-empty list of primitives is its member once, its values joined
 * by it, which `route.query` splits on the read.
 */
export function queryText(
    members: Record<string, unknown>,
    defaults?: Record<string, unknown>,
    separator?: string,
): string {
    const query = new URLSearchParams()
    let joined = ''
    let bare = ''
    for (const [name, value] of Object.entries(members)) {
        if (value === undefined) continue
        if (defaults !== undefined && spelledAlike(value, defaults[name]))
            continue
        if (isStructured(value)) query.append(name, canonicalJson(value))
        else if (!Array.isArray(value)) query.append(name, textOf(value))
        else if (value.length === 0) bare += `&${bareName(name)}`
        else if (separator !== undefined)
            joined += `&${joinedMember(name, value, separator)}`
        else for (const each of value) query.append(name, textOf(each))
    }
    const text = query.toString() + joined + bare
    return text.startsWith('&') ? text.slice(1) : text
}

/** A member's text: a `Date`'s is the ISO text it has in a body and a key (11.24), which 19.32 reads back. */
function textOf(value: unknown): string {
    return value instanceof Date ? value.toISOString() : String(value)
}

/** 30.50 — a list as one member, each value encoded as `URLSearchParams` encodes it, joined raw. */
function joinedMember(
    name: string,
    values: readonly unknown[],
    separator: string,
): string {
    // The sub-delims a query carries literally stay unescaped: `tags=a,b`, not `tags=a%2Cb`.
    const literal = encodeURIComponent(separator).replace(
        /%(2C|3B|3A|40|24|2F)/gi,
        (escaped) => decodeURIComponent(escaped),
    )
    let text = `${bareName(name)}=`
    for (let at = 0; at < values.length; at += 1) {
        if (at > 0) text += literal
        text += new URLSearchParams([['', textOf(values[at])]])
            .toString()
            .slice(1)
    }
    return text
}

/** Whether a member is written as JSON rather than as text: a record, or a list holding a record or a list. */
function isStructured(value: unknown): boolean {
    if (!Array.isArray(value)) return isPlainData(value)
    for (const each of value) if (isPlainData(each)) return true
    return false
}

/** 16.133 — whether an entry is a value: a file input left empty posts a nameless, empty file. */
function isChosen(entry: FormDataEntryValue): boolean {
    return typeof entry === 'string' || entry.name !== '' || entry.size !== 0
}

/** Whether two members write the same text into a query, per 30.28. */
function spelledAlike(value: unknown, fallback: unknown): boolean {
    if (fallback === undefined) return false
    const listed = Array.isArray(value)
    if (listed !== Array.isArray(fallback)) return false
    if (isStructured(value) || isStructured(fallback))
        return (
            isStructured(value) === isStructured(fallback) &&
            canonicalJson(value) === canonicalJson(fallback)
        )
    if (!listed) return textOf(value) === textOf(fallback)
    const values = value as unknown[]
    const fallbacks = fallback as unknown[]
    if (values.length !== fallbacks.length) return false
    for (let at = 0; at < values.length; at += 1)
        if (textOf(values[at]) !== textOf(fallbacks[at])) return false
    return true
}

/** A query member's name in the encoding `URLSearchParams` gives it, without its `=`. */
export function bareName(name: string): string {
    return new URLSearchParams([[name, '']]).toString().slice(0, -1)
}

/**
 * Name and value pairs as a record: a name given more than once is a list, one given once its text
 * — or the `File` a form's file input gave (16.128).
 *
 * 16.18 — a query's and a form's members, 38.61 — `abide call`'s `name=value` words, and `url`'s
 * query alike. 19.7 — EVERY NAME AN OWN MEMBER, `__proto__` included: these are names the REQUEST
 * chose, and an assignment would hand it the args' prototype instead.
 */
export function collapsed(
    entries: URLSearchParams | FormData,
): Record<string, FormDataEntryValue | FormDataEntryValue[]> {
    const members: Record<string, FormDataEntryValue | FormDataEntryValue[]> =
        {}
    for (const name of new Set(entries.keys())) {
        const values = entries.getAll(name).filter(isChosen)
        if (values.length === 0) continue
        putOwn(
            members,
            name,
            values.length === 1 ? (values[0] as FormDataEntryValue) : values,
        )
    }
    return members
}

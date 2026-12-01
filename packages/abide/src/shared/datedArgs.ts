// 19.32 — A `Date` CROSSES AS TEXT, so the args a wire carried hold its ISO text where an in-process call's
// hold the `Date`. Read off the document the annotation derives: a node declaring `date-time`, or a union of
// one with arms no text is.

import { isRecord } from './isRecord.ts'
import type { JsonValue } from './JsonValue.ts'
import { putOwn } from './putOwn.ts'

/** Whether `document` types anything as a `Date`. */
export function holdsDates(document: JsonValue): boolean {
    if (!isRecord(document)) return false
    if (isDated(document)) return true
    for (const key in document) {
        const held = document[key] as JsonValue
        if (Array.isArray(held) ? held.some(holdsDates) : holdsDates(held))
            return true
    }
    return false
}

/** `args`, checked against `document` already, with a `Date` for each text it types as one; `args` itself where none is. */
export function datedArgs(document: JsonValue, args: unknown): unknown {
    if (!isRecord(document)) return args
    if (typeof args === 'string')
        return isDated(document) ? new Date(args) : args
    if (Array.isArray(args)) {
        const items = membersOf(document, 'items')
        if (items === undefined) return args
        let dated: unknown[] | null = null
        for (let at = 0; at < args.length; at += 1) {
            const made = datedArgs(items, args[at])
            if (made === args[at]) continue
            dated ??= args.slice()
            dated[at] = made
        }
        return dated ?? args
    }
    if (!isRecord(args) || args instanceof Date) return args
    const properties = membersOf(document, 'properties')
    const rest = membersOf(document, 'additionalProperties')
    let dated: Record<string, unknown> | null = null
    for (const name of Object.keys(args)) {
        const member =
            isRecord(properties) && Object.hasOwn(properties, name)
                ? (properties[name] as JsonValue)
                : rest
        if (member === undefined) continue
        const made = datedArgs(member, args[name])
        if (made === args[name]) continue
        dated ??= { ...args }
        putOwn(dated, name, made)
    }
    return dated ?? args
}

/** A node whose text is a `Date`'s: `date-time`, or a union with an arm that is one and none any text is. */
function isDated(node: Record<string, unknown>): boolean {
    if (node.format === 'date-time') return true
    const arms = node.anyOf
    if (!Array.isArray(arms)) return false
    let dated = false
    for (const arm of arms as Record<string, unknown>[])
        if (arm.format === 'date-time') dated = true
        else if (
            arm.type === 'string' ||
            (Array.isArray(arm.type) && arm.type.includes('string'))
        )
            return false
    return dated
}

/** `keyword` of the node, or of the one arm of its union that declares it. */
function membersOf(
    node: Record<string, unknown>,
    keyword: string,
): JsonValue | undefined {
    if (node[keyword] !== undefined) return node[keyword] as JsonValue
    if (!Array.isArray(node.anyOf)) return undefined
    let found: JsonValue | undefined
    for (const arm of node.anyOf as Record<string, unknown>[]) {
        if (arm[keyword] === undefined) continue
        // Two arms shaped alike cannot be told apart, so neither's text is made anything of.
        if (found !== undefined) return undefined
        found = arm[keyword] as JsonValue
    }
    return found
}

// 19.32 — A `Date` CROSSES AS TEXT, so the args a wire carried hold its ISO text where an in-process call's
// hold the `Date`. Read off the document the annotation derives: a node declaring `date-time`, or a union of
// one with arms no text is.

import { isRecord } from './isRecord.ts'
import type { JsonValue } from './JsonValue.ts'
import { putOwn } from './putOwn.ts'
import { deepEqual } from './reactive/deepEqual.ts'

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
        return isDated(document) && !named(document, args)
            ? new Date(args)
            : args
    if (Array.isArray(args)) {
        const items = agreed(armsOf(document).map((arm) => arm.items))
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
    let dated: Record<string, unknown> | null = null
    for (const name of Object.keys(args)) {
        const member = memberOf(document, name)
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
        else if (arm.const !== undefined || arm.enum !== undefined) continue
        else if (
            arm.type === 'string' ||
            (Array.isArray(arm.type) && arm.type.includes('string'))
        )
            return false
    return dated
}

/** Whether an arm of the union names `text` itself, as `'now' | Date` does. */
function named(node: Record<string, unknown>, text: string): boolean {
    if (!Array.isArray(node.anyOf)) return false
    return (node.anyOf as Record<string, unknown>[]).some(
        (arm) =>
            arm.const === text ||
            (Array.isArray(arm.enum) && arm.enum.includes(text)),
    )
}

/** The node's arms where it is a union, or the node alone. */
function armsOf(node: Record<string, unknown>): Record<string, unknown>[] {
    return Array.isArray(node.anyOf)
        ? (node.anyOf as Record<string, unknown>[])
        : [node]
}

/** What the node declares the member `name` to be, in whichever of its arms declare one. */
function memberOf(
    node: Record<string, unknown>,
    name: string,
): JsonValue | undefined {
    return agreed(
        armsOf(node).map((arm) =>
            isRecord(arm.properties) && Object.hasOwn(arm.properties, name)
                ? arm.properties[name]
                : arm.additionalProperties,
        ),
    )
}

/** The one thing `declared` says: the arms that say nothing aside, all of them alike, or none. */
function agreed(declared: unknown[]): JsonValue | undefined {
    let found: JsonValue | undefined
    for (const each of declared) {
        if (!isRecord(each)) continue
        if (found === undefined) found = each as JsonValue
        else if (!deepEqual(each, found)) return undefined
    }
    return found
}

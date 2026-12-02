// 19.32 — A `Date` CROSSES AS TEXT, so the args a wire carried hold its ISO text where an in-process call's
// hold the `Date`. Read off the document the annotation derives: a text is made a `Date` where an arm of what
// stands there declares `date-time` and no other arm takes that text — an arm that declares no type takes
// any, and one naming its texts takes those alone.

import { isRecord } from './isRecord.ts'
import type { JsonValue } from './JsonValue.ts'
import { putOwn } from './putOwn.ts'

/** Whether `document` types anything as a `Date`. */
export function holdsDates(document: JsonValue): boolean {
    if (!isRecord(document)) return false
    if (document.format === 'date-time') return true
    for (const key in document) {
        const held = document[key] as JsonValue
        if (Array.isArray(held) ? held.some(holdsDates) : holdsDates(held))
            return true
    }
    return false
}

/** `args`, checked against `document` already, with a `Date` for each text it types as one; `args` itself where none is. */
export function datedArgs(document: JsonValue, args: unknown): unknown {
    return dated([document], args)
}

/**
 * `value` as `nodes` type it: every node a union leaves standing there, carried down together, so what
 * they agree on is asked of the text itself and nothing beside it.
 */
function dated(nodes: readonly unknown[], value: unknown): unknown {
    const arms: unknown[] = []
    for (const node of nodes) addArms(arms, node)
    if (typeof value === 'string')
        return isDateTo(arms, value) ? new Date(value) : value
    if (Array.isArray(value)) {
        const items: unknown[] = []
        for (const arm of arms)
            if (admits(arm, 'array'))
                items.push((arm as { items?: unknown }).items ?? true)
        let made: unknown[] | null = null
        for (let at = 0; at < value.length; at += 1) {
            const each = dated(items, value[at])
            if (each === value[at]) continue
            made ??= value.slice()
            made[at] = each
        }
        return made ?? value
    }
    if (!isRecord(value) || value instanceof Date) return value
    let made: Record<string, unknown> | null = null
    for (const name of Object.keys(value)) {
        const each = dated(membersOf(arms, name, value), value[name])
        if (each === value[name]) continue
        made ??= { ...value }
        putOwn(made, name, each)
    }
    return made ?? value
}

/** Adds to `arms` what `node` is: each arm of a union, at any depth of one, or the node. */
function addArms(arms: unknown[], node: unknown): void {
    if (isRecord(node) && Array.isArray(node.anyOf))
        for (const arm of node.anyOf) addArms(arms, arm)
    else if (node !== false) arms.push(node)
}

/** What each arm a record may be types the member `name` as; `true` where it takes anything there. */
function membersOf(
    arms: readonly unknown[],
    name: string,
    value: Record<string, unknown>,
): unknown[] {
    const members: unknown[] = []
    for (const arm of arms) {
        if (!admits(arm, 'object') || !fits(arm, value)) continue
        const { properties, additionalProperties } = arm as {
            properties?: unknown
            additionalProperties?: unknown
        }
        members.push(
            isRecord(properties) && Object.hasOwn(properties, name)
                ? properties[name]
                : (additionalProperties ?? true),
        )
    }
    return members
}

/** Whether the record could be `arm`, by its `const` and `enum` members: a union is told apart by them. */
function fits(arm: unknown, value: Record<string, unknown>): boolean {
    if (!isRecord(arm) || !isRecord(arm.properties)) return true
    for (const [name, member] of Object.entries(arm.properties))
        if (
            isRecord(member) &&
            Object.hasOwn(value, name) &&
            ((member.const !== undefined && member.const !== value[name]) ||
                (Array.isArray(member.enum) &&
                    !member.enum.includes(value[name] as JsonValue)))
        )
            return false
    return true
}

/** Whether `arm` takes a value of `type`: one that declares no type takes any. */
function admits(arm: unknown, type: string): boolean {
    if (!isRecord(arm) || arm.type === undefined) return true
    return Array.isArray(arm.type) ? arm.type.includes(type) : arm.type === type
}

/** Whether `arms` type `text` a `Date`: one is, and no other takes that text. */
function isDateTo(arms: readonly unknown[], text: string): boolean {
    let found = false
    for (const arm of arms) {
        if (!admits(arm, 'string')) continue
        if (!isRecord(arm)) return false
        const {
            format,
            enum: texts,
            const: only,
        } = arm as {
            format?: unknown
            enum?: unknown
            const?: unknown
        }
        if (format === 'date-time') found = true
        else if (only !== undefined) {
            if (only === text) return false
        } else if (!Array.isArray(texts) || texts.includes(text)) return false
    }
    return found
}

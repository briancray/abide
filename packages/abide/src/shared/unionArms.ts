// WHAT A UNION'S ARMS ARE, read one way wherever a schema document is walked: the arms text args are
// coerced by (19.7) and the arms a `Date` is made by (19.32). An arm that declares no type takes any
// value, and one naming its texts takes those alone.

import { isRecord } from './isRecord.ts'
import type { JsonValue } from './JsonValue.ts'

/** Adds to `arms` what `node` is: each arm of a union, at any depth of one, or the node. */
export function addArms(arms: unknown[], node: unknown): void {
    if (isRecord(node) && Array.isArray(node.anyOf))
        for (const arm of node.anyOf) addArms(arms, arm)
    else if (node !== false) arms.push(node)
}

/** Whether the record could be `arm`, by its `const` and `enum` members: a union is told apart by them. */
export function fits(arm: unknown, value: Record<string, unknown>): boolean {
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
export function admits(arm: unknown, type: string): boolean {
    if (!isRecord(arm) || arm.type === undefined) return true
    return Array.isArray(arm.type) ? arm.type.includes(type) : arm.type === type
}

/** Whether `arms` type `text` a `Date`: one is, and no other takes that text. */
export function isDateTo(arms: readonly unknown[], text: string): boolean {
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

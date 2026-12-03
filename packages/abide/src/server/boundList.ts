// 47.34 — A LIST BOUND IN A STATEMENT. A short list is a placeholder per value, its slots rounded up to
// a power of two and the last value repeated into the rest — `IN` reads a repeat as nothing new — so
// one call site prepares at most one statement per power of two rather than one per length. A long
// list is ONE value the dialect reads back — SQLite its JSON through `json_each`, Postgres a typed
// array through `unnest` — one statement whatever its length, and never past the count of values a
// statement binds.

import { SLOTTED_AT_MOST } from './SLOTTED_AT_MOST.ts'
import type { Dialect } from './sqlBody.ts'

/** The slots a list of `length` takes: 0 for none, `-1` for one value, else a power of two. */
export function slotsOf(length: number): number {
    if (length === 0) return 0
    if (length > SLOTTED_AT_MOST) return -1
    let slots = 1
    while (slots < length) slots *= 2
    return slots
}

/**
 * 47.34 — what a statement's text knows of `list`: its slots, and where it is one value, what its
 * values are — so one call site prepares one statement per shape.
 */
export function listShape(
    dialect: Dialect,
    list: readonly unknown[],
    refuse: (reason: string) => never,
): string {
    const slots = slotsOf(list.length)
    return slots === -1 ? `-1${dialect.listType(list, refuse)}` : String(slots)
}

/**
 * The text `list` stands for in a statement, its first value bound `at`th. 47.34 — an empty list is
 * one no row is in, which `IN` matches nothing and `NOT IN` all.
 */
export function listText(
    dialect: Dialect,
    list: readonly unknown[],
    at: number,
    refuse: (reason: string) => never,
): string {
    const slots = slotsOf(list.length)
    if (slots === 0)
        return (
            dialect.emptyList ??
            refuse(
                `an empty list, which ${dialect.system} spells no IN of: branch on its length`,
            )
        )
    if (slots === -1)
        return dialect.longList(
            dialect.param(at),
            dialect.listType(list, refuse),
        )
    let text = '('
    for (let slot = 0; slot < slots; slot += 1)
        text += slot === 0 ? dialect.param(at) : `, ${dialect.param(at + slot)}`
    return `${text})`
}

/** How many values `list` binds. */
export function boundCount(list: readonly unknown[]): number {
    const slots = slotsOf(list.length)
    return slots === -1 ? 1 : slots
}

/**
 * The values a list binds, pushed onto `bound`: each, then its last repeated to fill its slots; or
 * the one value a long list is. A list nested in one, or a value it cannot carry, is refused.
 */
export function bindList(
    dialect: Dialect,
    list: readonly unknown[],
    bound: unknown[],
    refuse: (reason: string) => never,
): void {
    const slots = slotsOf(list.length)
    if (slots === -1) {
        bound.push(dialect.longValue(list, refuse))
        return
    }
    for (const each of list) {
        if (Array.isArray(each))
            refuse('a list inside a list, which binds as no value')
        bound.push(each)
    }
    const last = list[list.length - 1]
    for (let at = list.length; at < slots; at += 1) bound.push(last)
}

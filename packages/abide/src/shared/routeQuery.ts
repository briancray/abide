// 30.41 — THE ADDRESS'S QUERY AS ONE VALUE, shaped and typed by the defaults it is asked with: read
// off `route.url`, and written by navigating to it.
//
// A PAIR (`pairReactive`) rather than a value of its own, so there is one source — the address — and
// nothing to keep in step with it: a back step, a link and a write all arrive through `route.url`.

import { CURRENT_ROUTER } from './CURRENT_ROUTER.ts'
import { navigate, noRouter } from './navigate.ts'
import { numberFromText } from './numberFromText.ts'
import { bareName, queryText } from './queryText.ts'
import { deepEqual } from './reactive/deepEqual.ts'
import { reactive } from './reactive/index.ts'
import { pairReactive } from './reactive/pairReactive.ts'
import type { Reactive } from './reactive/Reactive.ts'

/** What a query member's default can be: text, a number, a flag, or a list of text. */
export type QueryDefaults = Record<
    string,
    string | number | boolean | readonly string[]
>

/**
 * 30.41, 30.44, 30.50 — how `route.query` spells a list and how a write goes into the history: a
 * list joined by `separator` rather than repeated, and a write that pushes an entry where `replace`
 * is false.
 */
export type QueryOptions = {
    /** 30.41, 30.50 — what a list's values are joined by under one name, rather than the name repeated. */
    separator?: string | undefined
    /** 30.44 — whether a write replaces the history's entry rather than pushing one; `true` by default. */
    replace?: boolean | undefined
}

/** 30.41 — the value `route.query` reads, each member widened from its default's literal. */
export type QueryOf<Defaults extends QueryDefaults> = {
    [Name in keyof Defaults]: Defaults[Name] extends string
        ? string
        : Defaults[Name] extends number
          ? number
          : Defaults[Name] extends boolean
            ? boolean
            : string[]
}

// 30.48 — WHERE THE LAST WRITE TO AN ADDRESS IS STILL NAVIGATING, one per address and shared by
// every `route.query` of it, so a second write in the same turn — through another set of defaults
// or a spread of the first's value — builds on the first rather than on the address it left.
const NAVIGATING = new WeakMap<Reactive<URL>, Reactive<URL | undefined>>()

/**
 * The query of `address` — `route.url` — as a `Reactive` of the defaults' shape: each member read
 * off it, and a write navigating to the address that carries it.
 */
export function routeQuery<Defaults extends QueryDefaults>(
    address: Reactive<URL>,
    defaults: Defaults,
    options: QueryOptions = {},
): Reactive<QueryOf<Defaults>, Partial<QueryOf<Defaults>>> {
    let navigating = NAVIGATING.get(address)
    if (navigating === undefined) {
        navigating = reactive<URL | undefined>(undefined)
        NAVIGATING.set(address, navigating)
    }
    const going = navigating
    return pairReactive(
        {
            get: () => {
                const standing = address.get()
                return queryRead(
                    going.get() ?? standing,
                    defaults,
                    options.separator,
                )
            },
            set: (value) =>
                queryWrite(
                    address,
                    going,
                    defaults,
                    value as Record<string, unknown>,
                    options,
                ),
        },
        // 30.47 — a change to a member the defaults do not name, or to the path, is the same value.
        deepEqual,
    ) as unknown as Reactive<QueryOf<Defaults>, Partial<QueryOf<Defaults>>>
}

/** 30.41 — one member's value as `route.query` reads it, widened from its default's literal. */
export type QueryMemberOf<Default extends QueryDefaults[string]> = QueryOf<{
    member: Default
}>['member']

/**
 * 30.49 — ONE MEMBER OF THE QUERY AS A `Reactive` OF ITS OWN, for a part that binds a value: read
 * as `route.query({ [name]: fallback })` reads it, and a write that member's write, which leaves
 * every other member of the address standing (30.45).
 */
export function routeQueryMember<Default extends QueryDefaults[string]>(
    address: Reactive<URL>,
    name: string,
    fallback: Default,
    options: QueryOptions = {},
): Reactive<QueryMemberOf<Default>> {
    const whole = routeQuery(
        address,
        { [name]: fallback } as QueryDefaults,
        options,
    )
    return pairReactive(
        {
            get: () => (whole.get() as Record<string, unknown>)[name],
            set: (value) =>
                whole.set({ [name]: value } as Partial<QueryOf<QueryDefaults>>),
        },
        deepEqual,
    ) as unknown as Reactive<QueryMemberOf<Default>>
}

/** 30.41, 30.42 — each member the defaults name, parsed by its default's type. */
function queryRead(
    address: URL,
    defaults: QueryDefaults,
    separator: string | undefined,
): Record<string, unknown> {
    const read: Record<string, unknown> = {}
    const search = address.searchParams
    for (const name in defaults) {
        const fallback = defaults[name]
        if (Array.isArray(fallback)) {
            const values = search.getAll(name)
            // 30.28 — A NAME WITH NO `=` IS THE EMPTY LIST, and `URLSearchParams` reads it as `['']`.
            read[name] =
                values.length === 0
                    ? fallback
                    : values.length === 1 &&
                        values[0] === '' &&
                        `&${address.search.slice(1)}&`.includes(
                            `&${bareName(name)}&`,
                        )
                      ? []
                      : separator === undefined
                        ? values
                        : splitEach(values, separator)
            continue
        }
        const text = search.get(name)
        read[name] = text === null ? fallback : parsed(text, fallback)
    }
    return read
}

/** 30.41 — every repeat of a list member split on `separator`, in order. */
function splitEach(values: string[], separator: string): string[] {
    const split: string[] = []
    for (const value of values)
        for (const each of value.split(separator)) split.push(each)
    return split
}

/** 30.42 — a member's text as its default's type, or the default where the text is not one. */
function parsed(text: string, fallback: unknown): unknown {
    if (typeof fallback === 'number') {
        return numberFromText(text) ?? fallback
    }
    if (typeof fallback === 'boolean')
        return text === 'true' || text === '1'
            ? true
            : text === 'false' || text === '0'
              ? false
              : fallback
    return text
}

/**
 * 30.43, 30.44, 30.45, 30.46, 30.48, 30.50, 30.51 — navigates once, in place unless `replace` is false, to the standing address with the
 * members the defaults name rewritten from `value`, and every other member left where it stands.
 */
function queryWrite(
    current: Reactive<URL>,
    navigating: Reactive<URL | undefined>,
    defaults: QueryDefaults,
    value: Record<string, unknown>,
    options: QueryOptions,
): void {
    if (CURRENT_ROUTER.current === null) throw noRouter('A route.query write')
    const standing = navigating.peek() ?? (current.peek() as URL)
    const members: Record<string, unknown> = {}
    for (const name in defaults)
        members[name] = value[name] === undefined ? defaults[name] : value[name]
    const address = new URL(standing)
    let search = ''
    for (const member of address.search.slice(1).split('&')) {
        if (member === '') continue
        const name = new URLSearchParams(member).keys().next().value as string
        if (!Object.hasOwn(defaults, name)) search += `&${member}`
    }
    const own = queryText(members, defaults, options.separator)
    if (own !== '') search += `&${own}`
    address.search = search.slice(1)
    navigating.set(address)
    const arrived = (): void => {
        // A later write's navigation is still going, and stands until it arrives.
        if (navigating.peek() === address) navigating.set(undefined)
    }
    // 30.51 — `finally`, so a navigation that fails is reported as a link's is rather than dropped.
    void navigate(address, {
        replace: options.replace ?? true,
        keepScroll: true,
    }).finally(arrived)
}

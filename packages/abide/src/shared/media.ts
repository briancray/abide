// 23.30, 23.31 — WHETHER THE DOCUMENT MATCHES A MEDIA QUERY. A browser answers with `matchMedia` and
// its `change` event; a server has no viewport, so it answers false, and hydration reads that
// answer too (41.32).
//
// `online`'s shape, per query: a body rather than a value where there is a window, so a test
// process's server render reads 23.31's answer from the same module (22.11).
//
// 23.32 — ONE VALUE AND ONE LISTENER PER QUERY TEXT, made where the query is first asked: a
// component asking per instance would otherwise add a listener per mount and never remove one.
// Nothing runs at load, so an app that never names `media` does not ship a listener.

import { hydratedValue } from './hydrating.ts'
import type { Reactive } from './reactive/Reactive.ts'

const queries = new Map<
    string,
    {
        value: Reactive<boolean>
        list: MediaQueryList | undefined
        onChange: (event: MediaQueryListEvent) => void
        release: () => void
    }
>()

/** Whether the document matches `query`, as a `Reactive<boolean>`. */
export function media(query: string): Reactive<boolean> {
    const held = queries.get(query)
    if (held !== undefined) return held.value
    const list = typeof window === 'undefined' ? undefined : matchMedia(query)
    // 41.32 — the server's answer while the page hydrates, and the browser's after.
    // 23.30 — first asked inside a request, its home is still built outside it (`scoped.ts`).
    const { value, write, release } = hydratedValue(
        `media(${query})`,
        false,
        () => list?.matches === true,
    )
    const onChange = (event: MediaQueryListEvent): void => write(event.matches)
    list?.addEventListener('change', onChange)
    queries.set(query, { value, list, onChange, release })
    return value
}

/**
 * 38.213 — drops every held query and its listener, so the next ask calls `matchMedia` again: the
 * test preload's, between tests, where a test's fake `matchMedia` would otherwise meet the query an
 * earlier test asked.
 */
export function forgetMediaQueries(): void {
    for (const held of queries.values()) {
        held.list?.removeEventListener('change', held.onChange)
        held.release()
    }
    queries.clear()
}

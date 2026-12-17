// IN THE PAGE, through `reportInjectable.ts`'s `__REPORT__`: the browser specs that time compiled
// hydration walks against each other (`depth.spec.ts`, `grid.spec.ts`) set their arms up with it.

/**
 * The hydration-walk arms of a page whose compiled walks each sit under a root `[attribute="<name>"]`:
 * each arm's walk over its root, run once here, and the slots it left non-null on `__SLOTS__` — by
 * arm, and again as `runArms`' `work`. EVERY ARM MUST FIND EVERY SLOT: an arm that walked nothing
 * is the fastest on the table, and only the count tells it from a quick one.
 */
export function walkArms(
    attribute: string,
    arms: readonly { name: string; script: string }[],
): {
    walks: Record<string, () => void>
    found: Record<string, number>
    work: Record<string, Record<string, number>>
} {
    const walks: Record<string, () => void> = {}
    const found: Record<string, number> = {}
    const work: Record<string, Record<string, number>> = {}
    for (const { name, script } of arms) {
        const root = document.querySelector(`[${attribute}="${name}"]`)
        const walk = new Function('scope', script) as (
            root: Element | null,
        ) => void
        walks[name] = () => walk(root)
        walk(root)
        let count = 0
        for (const slot of (globalThis as unknown as { __SLOTS__: unknown[] })
            .__SLOTS__)
            if (slot != null) count += 1
        found[name] = count
        work[name] = { slotsFound: count }
    }
    return { walks, found, work }
}

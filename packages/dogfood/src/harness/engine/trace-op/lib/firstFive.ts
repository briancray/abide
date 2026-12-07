/** Five thousand items, each with two values to sort by. */
const ITEMS: { name: string; a: number; b: number }[] = []
for (let at = 0; at < 5000; at += 1)
    ITEMS.push({
        name: `Item ${at}`,
        a: (at * 7919) % 50_000,
        b: (at * 104_729) % 90_000,
    })

/** The five items first by `by`, timed as the measure `sort`. */
export function firstFive(by: 'a' | 'b') {
    performance.mark('sort:start')
    const sorted = [...ITEMS]
        .sort((one, other) => other[by] - one[by])
        .slice(0, 5)
    performance.measure('sort', 'sort:start')
    return sorted
}

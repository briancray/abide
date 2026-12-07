// One pass over the values per summary, counted where a test can read it.
const counted = { summaries: 0 }
const globals = globalThis as { __HARNESS_WORK__?: Record<string, object> }
globals.__HARNESS_WORK__ ??= {}
globals.__HARNESS_WORK__.summary = counted

const VALUES = [
    { group: 'Group 1', value: 4 },
    { group: 'Group 1', value: 2 },
    { group: 'Group 2', value: 8 },
    { group: 'Group 2', value: 5 },
    { group: 'Group 2', value: 1 },
]

/** How many values sit in `group`, their total, and the largest. */
export function summarize(group: string) {
    counted.summaries += 1
    let count = 0
    let total = 0
    let largest = 0
    for (const each of VALUES) {
        if (each.group !== group) continue
        count += 1
        total += each.value
        if (each.value > largest) largest = each.value
    }
    return { count, total, largest }
}

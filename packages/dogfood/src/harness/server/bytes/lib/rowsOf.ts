export type Row = { name: string; value: number }

/** `count` rows, each the same length. */
export function rowsOf(count: number): Row[] {
    const rows: Row[] = []
    for (let at = 0; at < count; at += 1)
        rows.push({
            name: `Item ${String(at).padStart(4, '0')}`,
            value: 1000 + (at % 9) * 100,
        })
    return rows
}

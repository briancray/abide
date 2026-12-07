import { reactive } from '@abide/abide'

/** A list of `count` items and the sum read from it: one call writes an item and reads the sum. */
export function summing(count: number): () => void {
    const opening: number[] = []
    for (let at = 0; at < count; at += 1) opening.push(1)
    const items = reactive(opening)
    const sum = reactive(() => {
        let total = 0
        for (const item of items.get()) total += item
        return total
    })
    sum.get()
    let written = 0
    return () => {
        written += 1
        const next = items.get().slice()
        next[0] = written
        items.set(next)
        sum.get()
    }
}

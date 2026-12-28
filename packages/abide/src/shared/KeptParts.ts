// 51.192 — ONE PART PER KEY, KEPT ACROSS CALLS: a part's handlers are the same functions at every call,
// so a spread rerun binds no listener again, and what it derives is its own, so a change wakes the
// parts whose answer it moved rather than every part reading the one value they share.
//
// A PART OWNS WHAT IT DERIVES. It is built where a spread first asks for it, whose rerun would stop
// what it built, so its stops are collected here and run as it is let go: once its key is no longer
// listed, or once what built the widget ends — a setup, or a request. Left running, they would stay
// on the readers of what they read, and every change after would mark each key ever listed.

import type { ItemKey } from './itemKey.ts'
import { type Disposer, owned, ownedInto } from './reactive/watch.ts'

/** The part built for each item a widget is asked for, by the item's key. */
export class KeptParts<Item, Made, Key extends ItemKey = ItemKey> {
    readonly #made = new Map<Key, Made>()
    // Only of the parts that derived something.
    readonly #stops = new Map<Key, Disposer[]>()
    readonly #keyOf: (item: Item) => Key
    readonly #make: (key: Key, item: Item) => Made
    readonly #listed: () => readonly Key[] | undefined
    readonly #count: () => number | undefined

    /**
     * `make`'s part per item, told apart by `keyOf`. `listed` is the keys listed now, read as a part
     * is built and so untracked by whoever hands it over; `count` is how many, given where writing the
     * keys out is a walk of the items.
     */
    constructor(
        keyOf: (item: Item) => Key,
        make: (key: Key, item: Item) => Made,
        listed: () => readonly Key[] | undefined,
        count: () => number | undefined = () => listed()?.length,
    ) {
        this.#keyOf = keyOf
        this.#make = make
        this.#listed = listed
        this.#count = count
        owned(() => {
            for (const key of this.#stops.keys()) this.#letGo(key)
        })
    }

    /** `item`'s part: the one kept for its key, or one built now. */
    of(item: Item): Made {
        const key = this.#keyOf(item)
        let made = this.#made.get(key)
        if (made !== undefined) return made
        if (this.#made.size > 64) this.#prune()
        const stops: Disposer[] = []
        made = ownedInto(stops, () => this.#make(key, item))
        this.#made.set(key, made)
        if (stops.length > 0) this.#stops.set(key, stops)
        return made
    }

    // Past 64 kept and twice the count listed, every part whose key is listed no more is let go — the
    // keys written out only then, so a list growing past 64 pays no walk of them per new one.
    #prune(): void {
        const count = this.#count()
        if (count === undefined || this.#made.size <= 2 * count) return
        const kept = new Set(this.#listed())
        for (const key of this.#made.keys())
            if (!kept.has(key)) {
                this.#letGo(key)
                this.#made.delete(key)
            }
    }

    /** 12.14 — what `key`'s part derived stops reading, now where nothing reads it, else after. */
    #letGo(key: Key): void {
        const stops = this.#stops.get(key)
        if (stops === undefined) return
        this.#stops.delete(key)
        for (const stop of stops) stop()
    }
}

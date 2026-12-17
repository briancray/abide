// AN ITEM THAT IS ITS OWN KEY AND LABEL: a string or a number tells itself apart and reads as itself, and
// a record carrying an `id` is told apart by it, so a behavior over such items takes `key` and
// `label` as options it may leave out; over any other item the type asks for them, since `String` of an
// object is `[object Object]` for every one. 49.8.
//
// A KEY IS KEPT AS IT IS (49.21): a number stays a number, so what a component picks is typed as its
// items' keys and compared exactly, and is text only where it becomes an element's id.

import { type Live, live } from './live.ts'
import { type Reactive, reactive } from './reactive/index.ts'
import { type Disposer, owned, ownedInto } from './reactive/watch.ts'

/** What tells one item from another: a string or a number, compared as it is and written as text only into an id. */
export type ItemKey = string | number

/** The key an item answers where no `key` is given: the item itself, or its `id`. */
export type KeyOf<Item> = Item extends string
    ? string
    : Item extends number
      ? number
      : Item extends { id: ItemKey }
        ? Item['id']
        : string

/**
 * `key`, optional where the item's own key — itself, or its `id` — is of a kind with the `Key` the
 * parts pick by: one assignable to the other, so a list of text picked as a union of words needs no
 * `key`, and a list of numbers picked as text does.
 */
export type KeyOption<Item, Key extends ItemKey = ItemKey> = [Item] extends [
    ItemKey | { id: ItemKey },
]
    ? [KeyOf<Item>] extends [Key]
        ? OptionalKey<Item, Key>
        : [Key] extends [KeyOf<Item>]
          ? OptionalKey<Item, Key>
          : RequiredKey<Item, Key>
    : RequiredKey<Item, Key>

type OptionalKey<Item, Key> = {
    /** What tells one item from another. Its `id`, or the item itself where it has none, by default. */
    key?: ((item: Item) => Key) | undefined
}

type RequiredKey<Item, Key> = {
    /** What tells one item from another. */
    key: (item: Item) => Key
}

/** `label`, optional where the item is a string or a number and so reads as itself. */
export type LabelOption<Item> = [Item] extends [string | number]
    ? {
          /** What an item reads as. The item itself by default. */
          label?: ((item: Item) => string) | undefined
      }
    : {
          /** What an item reads as. */
          label: (item: Item) => string
      }

/** `item` as the function given writes it, or as itself where none is given — read each call (49.11). */
export function writtenBy<Item>(
    given: ((item: Item) => string) | undefined,
    item: Item,
): string {
    return given === undefined ? String(item) : given(item)
}

/** What tells an item apart, as a behavior's `key` option answers: what `options.key` answers, else
 * the item's `id`, else the item itself — `options.key` read each call (49.11). */
export function keyerOf<Item, Key extends ItemKey>(
    options: KeyOption<Item, Key>,
): (item: Item) => Key {
    // `KeyOption` is a conditional over a generic `Item`, so its `key` is not visible until it resolves.
    const keyed = options as OptionalKey<Item, Key>
    return (item) => {
        const given = keyed.key
        if (given !== undefined) return given(item)
        return (
            typeof item === 'object' && item !== null
                ? (item as unknown as { id: Key }).id
                : item
        ) as Key
    }
}

// 51.192 — the stops of what each part `ownedPart` built derived, run as the part is let go.
const PART_STOPS = new WeakMap<object, Disposer[]>()

/**
 * `make`'s part, built as `unowned` builds — a part's spread is where it is first asked for, and its
 * rerun would stop what it built — with what it derives kept to be let go with it (51.192).
 */
export function ownedPart<Made extends object>(make: () => Made): Made {
    const stops: Disposer[] = []
    const made = ownedInto(stops, make)
    if (stops.length > 0) PART_STOPS.set(made, stops)
    return made
}

/** 51.192, 12.14 — what `part` derived stops reading, now where nothing reads it, else after. */
function letPartGo(part: unknown): void {
    // A primitive is no key of a `WeakMap`, and `get` answers it `undefined`.
    const stops = PART_STOPS.get(part as object)
    if (stops === undefined) return
    PART_STOPS.delete(part as object)
    for (const stop of stops) stop()
}

/** Every part `made` holds let go when what is building it now ends: a setup, or a request. */
export function partsOwned(made: Map<unknown, unknown>): void {
    owned(() => {
        for (const part of made.values()) letPartGo(part)
    })
}

/**
 * Past 64 made and twice the `shown` count, lets go of every one whose key `listed` no longer names —
 * `listed` asked only then, so a list growing past 64 pays no walk of its keys per new one.
 */
export function keepListed<Key>(
    made: Map<Key, unknown>,
    shown: number,
    listed: () => Iterable<Key>,
): void {
    if (made.size <= 64 || made.size <= 2 * shown) return
    const kept = new Set(listed())
    for (const [key, stale] of made)
        if (!kept.has(key)) {
            letPartGo(stale)
            made.delete(key)
        }
}

/**
 * What `made` holds for `key`, else what `make` builds for it, kept — pruned by `keepListed` before
 * a new one is kept, and `shown` asked only once past 64, so a part asked for again costs one lookup.
 */
export function keptFor<Key, Made>(
    made: Map<Key, Made>,
    key: Key,
    shown: () => number,
    listed: () => Iterable<Key>,
    make: (key: Key) => Made,
): Made {
    let held = made.get(key)
    if (held === undefined) {
        if (made.size > 64) keepListed(made, shown(), listed)
        held = make(key)
        made.set(key, held)
    }
    return held
}

/**
 * 51.192 — whether `picked` holds a key, as one computed per key, so a pick wakes the parts whose key
 * it moved in or out rather than every part reading the one set. Each is an `ownedPart`, let go when
 * pruned or when the parts' owner ends, or it stays on `picked`'s readers, and every pick after marks
 * each key the list ever rendered.
 */
export function pickedCells(
    picked: Reactive<ReadonlySet<ItemKey>>,
    shown: () => number,
    listed: () => Iterable<ItemKey>,
): (key: ItemKey) => Reactive<boolean> {
    const cells = new Map<ItemKey, Reactive<boolean>>()
    partsOwned(cells)
    const make = (key: ItemKey) =>
        ownedPart(() => reactive((): boolean => picked.get().has(key)))
    return (key) => keptFor(cells, key, shown, listed, make)
}

/** The keys of `items` in order, as `keyOf` tells each apart: one computed every part reads (49.16). */
export function listedKeys<Item, Key extends ItemKey>(
    items: Live<readonly Item[]>,
    keyOf: (item: Item) => Key,
): Reactive<readonly Key[]> {
    return reactive((): readonly Key[] => {
        const written: Key[] = []
        for (const item of live(items)) written.push(keyOf(item))
        return written
    })
}

/** `wanted` where `listed` holds it, else the first listed: what a key no item has stands for. */
export function listedOrFirst<Key extends ItemKey>(
    listed: readonly Key[],
    wanted: Key | undefined,
): Key | undefined {
    return wanted !== undefined && listed.includes(wanted) ? wanted : listed[0]
}

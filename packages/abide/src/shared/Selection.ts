// 51.98-51.103 — WHAT A PICK DOES TO A SELECTION, of one key or of many: what `listbox` and `tree`
// share about it. Over many, a press picks its item alone, toggles it with the platform's `mod` held,
// and with Shift selects the run of the list from the anchor — the item the last pick or toggle landed
// on — to it.

import { isApplePlatform } from './isApplePlatform.ts'
import type { ItemKey } from './itemKey.ts'
import { type Reactive, reactive } from './reactive/index.ts'

/** What a pick holds: every one picked where it picks many, else the one picked or none. */
export type Picked<Item, Multiple extends boolean> = Multiple extends true
    ? readonly Item[]
    : Item | undefined

const NONE: ReadonlySet<ItemKey> = new Set()

/** 51.74, 51.100 — every key of `order` from `from` to `to`, either way round, or `undefined` where either is not listed. */
export function runOf<Key extends ItemKey>(
    order: readonly Key[],
    from: Key,
    to: Key,
): Key[] | undefined {
    const start = order.indexOf(from)
    const end = order.indexOf(to)
    if (start === -1 || end === -1) return undefined
    return order.slice(Math.min(start, end), Math.max(start, end) + 1)
}

/**
 * 51.55, 51.99, 51.204 — what a pick into a list of many makes of `held`: `item` added where nothing
 * held carries its key, and taken out where something does.
 */
export function toggled<Item>(
    held: readonly Item[],
    item: Item,
    key: (item: Item) => ItemKey,
): readonly Item[] {
    const picked = key(item)
    const kept = held.filter((each) => key(each) !== picked)
    return kept.length === held.length ? [...held, item] : kept
}

const ITSELF = (key: ItemKey): ItemKey => key

/** The keys a `listbox` or a `tree` holds selected, and the gestures that change them. */
export class Selection {
    readonly selected: Reactive<Picked<ItemKey, boolean>>
    readonly many: boolean
    // The keys selected as a set, read once per item an attribute asks about; only where it picks many.
    readonly keys: Reactive<ReadonlySet<ItemKey>>
    // 51.100 — where a range runs from.
    anchor: ItemKey | undefined = undefined

    constructor(
        selected: Reactive<Picked<ItemKey, boolean>> | undefined,
        many: boolean,
    ) {
        this.many = many
        this.selected =
            selected ??
            ((many
                ? reactive<readonly ItemKey[]>([])
                : reactive<ItemKey | undefined>(undefined)) as Reactive<
                Picked<ItemKey, boolean>
            >)
        const held = this.selected as Reactive<readonly ItemKey[] | undefined>
        this.keys = reactive(() => (many ? new Set(held.get() ?? []) : NONE))
    }

    /** Whether `key` is selected, read live. */
    has(key: ItemKey): boolean {
        return this.many
            ? this.keys.get().has(key)
            : (this.selected as Reactive<ItemKey | undefined>).get() === key
    }

    /** The keys selected, in the order they were. */
    list(): readonly ItemKey[] {
        const now = this.selected.get()
        if (this.many) return (now as readonly ItemKey[] | undefined) ?? []
        return now === undefined ? [] : [now as ItemKey]
    }

    // 49.19 — each gesture answers whether its write landed, and moves the anchor only where it did.

    /** Selects `key` alone. */
    pick(key: ItemKey): boolean {
        if (this.selected.set(this.many ? [key] : key) !== undefined)
            return false
        this.anchor = key
        return true
    }

    /** Adds `key` to the selection, or takes it out where it is in it already. */
    toggle(key: ItemKey): boolean {
        if (!this.many) return this.pick(key)
        const now =
            (this.selected.peek() as readonly ItemKey[] | undefined) ?? []
        if (this.selected.set(toggled(now, key, ITSELF)) !== undefined)
            return false
        this.anchor = key
        return true
    }

    /** Puts `key` in the selection or takes it out, answering the write's refusal; already so, it writes nothing. */
    put(key: ItemKey, on: boolean): unknown {
        const now = this.selected.peek()
        const held = this.many
            ? ((now as readonly ItemKey[] | undefined) ?? []).includes(key)
            : now === key
        if (held === on) return undefined
        return this.selected.set(
            this.many
                ? toggled((now as readonly ItemKey[]) ?? [], key, ITSELF)
                : on
                  ? key
                  : undefined,
        )
    }

    /** 51.100 — selects the run of `order` from the anchor to `to`, the anchor being `from` where there is none listed. */
    extend(
        from: ItemKey | undefined,
        to: ItemKey,
        order: () => readonly ItemKey[],
    ): boolean {
        if (!this.many) return this.pick(to)
        const list = order()
        const anchor =
            this.anchor === undefined || !list.includes(this.anchor)
                ? (from ?? to)
                : this.anchor
        const run = runOf(list, anchor, to)
        if (run === undefined) return this.pick(to)
        if (this.selected.set(run) !== undefined) return false
        this.anchor = anchor
        return true
    }

    /** 51.101 — selects every key of `order`, where it picks many. */
    all(order: () => readonly ItemKey[]): boolean {
        return this.many && this.selected.set([...order()]) === undefined
    }

    /** 51.99 — a press on `key`: Shift extends to it from `from`, `mod` toggles it, and a bare press picks it alone. */
    press(
        key: ItemKey,
        event: MouseEvent,
        from: ItemKey | undefined,
        order: () => readonly ItemKey[],
    ): boolean {
        if (event.shiftKey) return this.extend(from, key, order)
        if (isApplePlatform() ? event.metaKey : event.ctrlKey)
            return this.toggle(key)
        return this.pick(key)
    }
}

// 51.55, 51.204 — THE ITEMS A FIELD PICKS FROM ITS LIST, one or many: what `select` and `combobox` share
// about their `value`. A `Selection` holds KEYS and a run of them from an anchor; a field's value is
// the items themselves, so what is picked still reads where the list no longer holds it.

import type { ItemKey } from './itemKey.ts'
import { KeptParts } from './KeptParts.ts'
import type { Listbox } from './listbox.ts'
import { type Bindable, bindable } from './reactive/bindable.ts'
import { type Reactive, reactive } from './reactive/index.ts'
import { type Picked, toggled } from './Selection.ts'
import { withPart } from './withPart.ts'

const NONE: readonly never[] = []

/** The items a field's `value` holds, and the writes a pick makes to it. */
export class PickedItems<Item> {
    readonly many: boolean
    readonly value: Reactive<Picked<Item, boolean>>
    /** Every item picked, one or many, read the same way by what marks and submits them. */
    readonly items: Reactive<readonly Item[]>
    readonly #key: (item: Item) => ItemKey
    readonly #cells: KeptParts<Item, Reactive<boolean>>

    /** The picks `value` holds, or ones of its own; `listed` answers the items listed, untracked. */
    constructor(
        value: Bindable<Picked<Item, boolean>> | undefined,
        many: boolean,
        key: (item: Item) => ItemKey,
        listed: () => readonly Item[] | undefined,
    ) {
        this.many = many
        this.#key = key
        const held = (bindable(value) ??
            (many
                ? reactive<readonly Item[]>([])
                : reactive<Item | undefined>(undefined))) as Reactive<
            Picked<Item, boolean>
        >
        this.value = held
        const items = reactive((): readonly Item[] => {
            const now = held.get()
            if (many) return (now ?? NONE) as readonly Item[]
            return now === undefined ? NONE : [now as Item]
        })
        this.items = items
        const keys = reactive(() => {
            const picked = new Set<ItemKey>()
            for (const each of items.get()) picked.add(key(each))
            return picked
        })
        // 51.192 — an option's own answer to whether it is picked.
        this.#cells = new KeptParts(
            key,
            (each) => reactive((): boolean => keys.get().has(each)),
            () => listed()?.map(key),
            () => listed()?.length,
        )
    }

    /** The items picked now, untracked. */
    now(): readonly Item[] {
        return this.items.peek() ?? NONE
    }

    // 49.19 — each write answers whether it landed.

    /** Picks `item`; where it picks many, adds it or takes it out. */
    pick(item: Item): boolean {
        return (
            this.value.set(
                this.many ? toggled(this.now(), item, this.#key) : item,
            ) === undefined
        )
    }

    /** Takes `item` out, where it picks many. */
    unpick(item: Item): boolean {
        const removed = this.#key(item)
        return (
            this.value.set(
                this.now().filter((each) => this.#key(each) !== removed),
            ) === undefined
        )
    }

    /** `option`, `item`'s in a `listbox`, saying under `named` whether the item is picked. */
    option<const Named extends object>(
        option: ReturnType<Listbox<Item>['option']>,
        item: Item,
        named: Named,
    ): ReturnType<Listbox<Item>['option']> & Named {
        const picked = this.#cells.of(item)
        const part = withPart(option, named, {
            get 'data-selected'() {
                return picked.get() ? '' : undefined
            },
        })
        // Where it picks many, what is selected is what is picked, not the option the arrows are on.
        if (this.many)
            withPart(part, {
                get 'aria-selected'() {
                    return picked.get() ? 'true' : 'false'
                },
            })
        return part
    }
}

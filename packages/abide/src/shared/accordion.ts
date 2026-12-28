// 51.120, 51.121, 51.219 — A STACK OF DISCLOSURES over the items an app lists, at most one open or any
// number, as parts it spreads onto a button and a region per item of its own: WAI-ARIA's accordion.
// Each item's parts are a `disclosure`, open while `open` holds its key, carrying `data-accordion`
// beside `data-disclosure`, its button moving the focus along the headers on the arrow keys.

import { type Disclosure, disclosure } from './disclosure.ts'
import {
    type ItemKey,
    keyerOf,
    type KeyOf,
    type KeyOption,
    listedKeys,
} from './itemKey.ts'
import { KeptParts } from './KeptParts.ts'
import type { Live } from './live.ts'
import { madeId } from './madeId.ts'
import { type Bindable, bindable } from './reactive/bindable.ts'
import type { Reactive } from './reactive/index.ts'
import { reactiveOver } from './reactiveOver.ts'
import { rovedTo } from './roving.ts'
import { type Picked, Selection } from './Selection.ts'
import { withPart } from './withPart.ts'

/** The sections, how each is told apart, which are open, and whether many may be at once. */
export type AccordionOptions<
    Item,
    Multiple extends boolean = false,
    Key extends ItemKey = KeyOf<Item>,
> = {
    /** The base the ids its parts write are derived from; unique on the page. One is made where none is given. */
    id?: string | undefined
    /** The sections, in the order they render, which the arrow keys move along; a function is read live. */
    items: Live<readonly Item[]>
    /** Whether any number may be open at once. `false` by default: opening one closes the one open. */
    multiple?: Multiple | undefined
    /** The key open, or every key open where many may be: a `Reactive` to read and set. Held by the parts, and handed back as `open`, where none is given. */
    open?: Bindable<Picked<Key, Multiple>> | undefined
} & KeyOption<Item, Key>

/** The parts `accordion` hands back: `<button {...faq.item(question).button}>`. */
export type Accordion<
    Item,
    Multiple extends boolean = false,
    Key extends ItemKey = KeyOf<Item>,
> = {
    /** The base its parts' ids are derived from. */
    readonly id: string
    /** An item's button and region: a `disclosure`'s parts, named for the accordion too. */
    item(item: Item): Omit<Disclosure, 'button' | 'region'> & {
        readonly button: Disclosure['button'] & {
            readonly 'data-accordion-button': ''
            /** The header's id, which the arrow keys move the focus to. */
            readonly id: string
            /** 51.219 — ↑ and ↓ move the focus to the header before and after, Home and End to the first and the last. */
            readonly onkeydown: (event: KeyboardEvent) => void
        }
        readonly region: Disclosure['region'] & {
            readonly 'data-accordion-region': ''
        }
    }
    /** The key open, or every key open where many may be; written, it opens and closes. */
    readonly open: Reactive<Picked<Key, Multiple>>
}

/** WAI-ARIA's accordion: a disclosure per item, at most one open unless `multiple`. */
export function accordion<
    Item,
    Multiple extends boolean = false,
    Key extends ItemKey = KeyOf<Item>,
>(
    options: AccordionOptions<Item, Multiple, Key>,
): Accordion<Item, Multiple, Key> {
    const keyOf = keyerOf(options)
    const keysOf = listedKeys(options.items, keyOf)
    // 51.121 — picking one, opening a key is the only key open, and closing it leaves none.
    const open = new Selection(
        bindable(options.open) as
            Reactive<Picked<ItemKey, boolean>> | undefined,
        options.multiple === true,
    )
    const base = options.id ?? madeId('accordion')
    const buttonId = (key: Key) => `${base}-${encodeURIComponent(key)}-button`
    // 51.219 — the focus moves along the headers in the order the items list them, wrapping.
    const move = (from: Key, event: KeyboardEvent): void => {
        const to = rovedTo(event.key, 'vertical', keysOf.get(), from)
        if (to === undefined) return
        event.preventDefault()
        globalThis.document?.getElementById(buttonId(to))?.focus()
    }
    // 51.120 — each item's parts built once and kept, so a render asking again builds nothing.
    type Parts = ReturnType<Accordion<Item, Multiple, Key>['item']>
    const make = (key: Key): Parts => {
        const shown = disclosure({
            id: `${base}-${encodeURIComponent(key)}`,
            open: reactiveOver(
                () => open.has(key),
                (on: boolean) => open.put(key, on),
            ),
        })
        // 49.3 — a disclosure's parts, named for the accordion beside the disclosure: the same
        // parts, written into.
        return {
            ...shown,
            button: withPart(shown.button, {
                'data-accordion-button': '',
                id: buttonId(key),
                onkeydown: (event: KeyboardEvent) => move(key, event),
            }),
            region: withPart(shown.region, {
                'data-accordion-region': '',
            }),
        }
    }
    const built = new KeptParts(keyOf, make, () => keysOf.peek())
    return {
        id: base,
        item: (item) => built.of(item),
        open: open.selected as Reactive<Picked<Key, Multiple>>,
    }
}

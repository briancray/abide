// 50.65-50.67 — A VIEWER OVER A SET OF PICTURES: a `carousel` inside a `dialog`, its arrow keys bound
// with `hotkeys` to the carousel's own buttons. The `<dialog>`'s part is the lightbox's; the carousel's
// go on elements of their own inside it, so they are handed back whole as `carousel` (49.18). `show`
// opens it resting on the one picked.

import { type Carousel, carousel, type CarouselOptions } from './carousel.ts'
import { dialog, type DialogParts } from './dialog.ts'
import { hotkeyListener } from './hotkeyListener.ts'
import type { ItemKey, KeyOf } from './itemKey.ts'
import type { Bindable } from './reactive/bindable.ts'
import type { Reactive } from './reactive/index.ts'
import { withPart } from './withPart.ts'

/** The items, how each is told apart, the one it rests on, and whether it is showing. */
export type LightboxOptions<
    Item,
    Key extends ItemKey = KeyOf<Item>,
> = CarouselOptions<Item, Key> & {
    /** Whether it is showing: a `Reactive` to read and write it. One of its own by default. */
    open?: Bindable<boolean> | undefined
}

/** The dialog's parts, the carousel's, whether it is showing, and what opens it on an item. */
export type Lightbox<Item, Key extends ItemKey = KeyOf<Item>> = {
    /** The `<dialog>`'s part: `dialog`'s, with the arrow keys stepping the carousel. */
    readonly dialog: DialogParts['dialog'] & {
        readonly 'data-lightbox-dialog': ''
        readonly onkeydown: (event: KeyboardEvent) => void
    }
    /** An element inside the `<dialog>` standing for its backdrop: `dialog`'s. */
    readonly backdrop: DialogParts['backdrop'] & {
        readonly 'data-lightbox-backdrop': ''
    }
    /** The carousel inside the `<dialog>`, handed back whole. */
    readonly carousel: Carousel<Item, Key>
    /** Whether it is showing — the `open` it was handed, or one of its own. */
    readonly open: Reactive<boolean>
    /** Opens it resting on the item `key` names. */
    show(key: Key): void
}

/** A carousel in a dialog, stepped by the arrow keys, opened on the item picked. */
export function lightbox<Item, Key extends ItemKey = KeyOf<Item>>(
    options: LightboxOptions<Item, Key>,
): Lightbox<Item, Key> {
    const pictures = carousel<Item, Key>(options)
    const shown = dialog(options)
    // 50.66 — an arrow is a press on the carousel's own button, disabled at its end as that one is.
    const press =
        (part: { readonly disabled?: unknown; readonly onclick?: unknown }) =>
        () => {
            if (part.disabled !== true) (part.onclick as () => void)()
        }
    const keys = hotkeyListener({
        arrowleft: press(pictures.previous),
        arrowright: press(pictures.next),
    })
    return {
        // 50.65
        dialog: withPart({}, shown.dialog, {
            'data-lightbox-dialog': '',
            onkeydown: keys,
        } as const),
        backdrop: withPart({}, shown.backdrop, {
            'data-lightbox-backdrop': '',
        } as const),
        carousel: pictures,
        open: shown.open,
        // 50.67 — 49.19, both writes land or neither: a refused opening puts the pick back.
        show: (key: Key) => {
            const before = pictures.selected.peek()
            if (pictures.selected.set(key) !== undefined) return
            if (shown.open.set(true) !== undefined)
                pictures.selected.set(before)
        },
    }
}

// 51.34-51.42 — WAI-ARIA's tabs, as parts an app spreads onto elements of its own: a tab list, a
// tab per item, and a panel — one following the selection, or one per tab, kept while hidden. The
// server writes every attribute, so the page is the selected tab's before it hydrates.

import { checkParts } from './checkParts.ts'
import {
    type ItemKey,
    keptFor,
    keyerOf,
    type KeyOf,
    type KeyOption,
    listedKeys,
    listedOrFirst,
} from './itemKey.ts'
import { type Live, live } from './live.ts'
import { madeId } from './madeId.ts'
import { type Bindable, bindable } from './reactive/bindable.ts'
import { type Reactive, reactive } from './reactive/index.ts'
import { reactiveOver } from './reactiveOver.ts'
import { rovedTo } from './roving.ts'

/** The tabs, how each is told apart, and the one selected. */
export type TabsOptions<Item, Key extends ItemKey = KeyOf<Item>> = {
    /** The base the ids its parts write are derived from; unique on the page. One is made where none is given. */
    id?: string | undefined
    /** The tabs, in the order they render; a function is read live. */
    items: Live<readonly Item[]>
    /** The selected tab's key, where the app holds it: a `Reactive` to read and set the pick. Held by the parts, and handed back as `selected`, where none is given. A key no tab has selects the first. */
    selected?: Bindable<Key | undefined> | undefined
    /** Which way the tab list runs, and so which arrows move along it: across by default, or down; a function is read live. */
    orientation?: Live<'horizontal' | 'vertical'> | undefined
} & KeyOption<Item, Key>

/** One tab's parts: its button, and the panel kept for it alone, hidden while another is selected. */
export type TabParts = {
    /** The tab's attributes and its click, on a `<button>`. */
    readonly button: {
        readonly type: 'button'
        readonly role: 'tab'
        readonly 'data-tabs-tab': ''
        readonly id: string
        readonly 'aria-controls': string | undefined
        readonly 'aria-selected': 'true' | 'false'
        readonly tabindex: '0' | '-1'
        readonly 'data-selected': '' | undefined
        readonly onclick: () => void
    }
    /** The attributes of a panel shown for this tab alone and kept, hidden, while another is selected. */
    readonly panel: {
        readonly role: 'tabpanel'
        readonly 'data-tabs-panel': ''
        readonly tabindex: '0'
        readonly id: string
        readonly 'aria-labelledby': string
        readonly hidden: boolean
    }
}

/** The parts `tabs` hands back, each spread onto an element: `<button {...view.tab('notes').button}>`. */
export type Tabs<Item, Key extends ItemKey = KeyOf<Item>> = {
    /** The base its parts' ids are derived from. */
    readonly id: string
    /** The tab list's attributes and its keyboard. */
    readonly list: {
        readonly role: 'tablist'
        readonly 'data-tabs-list': ''
        readonly 'aria-orientation': 'horizontal' | 'vertical'
        readonly onkeydown: (event: KeyboardEvent) => void
    }
    /** One tab's parts. */
    tab(item: Item): TabParts
    /** The attributes of the one panel every tab shows in, holding whichever is selected. */
    readonly panel: {
        readonly role: 'tabpanel'
        readonly 'data-tabs-panel': ''
        readonly tabindex: '0'
        readonly id: string | undefined
        readonly 'aria-labelledby': string | undefined
    }
    /** The key of the tab selected, the first tab's where none is picked; written, it picks one. */
    readonly selected: Reactive<Key | undefined>
}

/** WAI-ARIA's tabs: a list of tabs and the panels they show, as parts to spread. */
export function tabs<Item, Key extends ItemKey = KeyOf<Item>>(
    options: TabsOptions<Item, Key>,
): Tabs<Item, Key> {
    const keyOf = keyerOf(options)
    const keysOf = listedKeys(options.items, keyOf)
    const picked =
        bindable(options.selected) ?? reactive<Key | undefined>(undefined)
    // 51.34 — a key no tab has selects the first.
    // A computed over a generic key reads back as `Awaited` of it, which the key is.
    const current = reactive((): Key | undefined =>
        listedOrFirst(
            keysOf.get() as readonly Key[],
            picked.get() as Key | undefined,
        ),
    ) as unknown as Reactive<Key | undefined>
    // Hydration runs setup again (41.6), and every attribute naming one is bound to it, so the ids
    // are rewritten together.
    const base = options.id ?? madeId('tabs')
    const tabId = (key: Key) => `${base}-tab-${encodeURIComponent(key)}`
    const panelId = (key: Key) => `${base}-panel-${encodeURIComponent(key)}`
    if (process.env.NODE_ENV !== 'production') checkParts('tabs', base)

    // 51.38 — a key that selects moves focus with it.
    const select = (key: Key): void => {
        if (picked.set(key) === undefined)
            globalThis.document?.getElementById(tabId(key))?.focus()
    }

    // 51.220 — which way the list runs, read where it is used.
    const orientation = () => live(options.orientation) ?? 'horizontal'
    const list: Tabs<Item, Key>['list'] = {
        role: 'tablist',
        'data-tabs-list': '',
        get 'aria-orientation'() {
            return orientation()
        },
        // 51.36 — the arrows along the list's orientation.
        onkeydown: (event: KeyboardEvent) => {
            const key = rovedTo(
                event.key,
                orientation(),
                keysOf.get(),
                current.get() as Key,
            )
            if (key === undefined) return
            event.preventDefault()
            select(key)
        },
    }

    // Each key's parts built once and kept, so a selection reruns a tab's spread with the same click.
    const make = (key: Key): TabParts => {
        return {
            button: {
                type: 'button',
                role: 'tab',
                'data-tabs-tab': '',
                id: tabId(key),
                // 51.40 — only the selected tab names its panel: the shared panel exists for it alone, so a
                // tab naming its own while another is selected would name nothing.
                get 'aria-controls'() {
                    return current.get() === key ? panelId(key) : undefined
                },
                get 'aria-selected'() {
                    return current.get() === key ? 'true' : 'false'
                },
                // 51.39 — only the selected tab is in the page's tab order.
                get tabindex() {
                    return current.get() === key ? '0' : '-1'
                },
                get 'data-selected'() {
                    return current.get() === key ? '' : undefined
                },
                onclick: () => select(key),
            },
            // 51.40 — a tab's own panel is hidden while another is selected.
            panel: {
                role: 'tabpanel',
                'data-tabs-panel': '',
                tabindex: '0',
                id: panelId(key),
                'aria-labelledby': tabId(key),
                get hidden() {
                    return current.get() !== key
                },
            },
        }
    }

    const built = new Map<Key, TabParts>()
    const listedNow = () => keysOf.peek() ?? []
    const tab = (item: Item): TabParts =>
        keptFor(built, keyOf(item), () => listedNow().length, listedNow, make)

    // 51.40 — the shared panel takes the selected tab's id, so that tab's `aria-controls` names it.
    const panel: Tabs<Item, Key>['panel'] = {
        role: 'tabpanel',
        'data-tabs-panel': '',
        tabindex: '0',
        get id() {
            const shown = current.get()
            return shown === undefined ? undefined : panelId(shown)
        },
        get 'aria-labelledby'() {
            const shown = current.get()
            return shown === undefined ? undefined : tabId(shown)
        },
    }

    const selected = reactiveOver(
        () => current.get(),
        (key: Key | undefined) => picked.set(key),
    )
    return { id: base, list, tab, panel, selected }
}

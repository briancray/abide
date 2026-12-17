// 51.13-51.29, 51.55, 51.56, 51.57, 51.106, 51.190, 51.191, 51.211-51.218, 49.19 — A FIELD THAT LISTS WHAT MATCHES AS IT IS TYPED IN, as parts an app
// spreads onto an input, a popup and options of its own: WAI-ARIA's combobox with a list popup. Focus
// stays in the input, which names the active option as its `aria-activedescendant`; the list is a
// `listbox` the input's keys move through, opened in the top layer against the input as `popover`
// opens one. Bound to an array, it picks many: each pick adds an item or takes it out again. Given
// `group`, the list is WAI-ARIA's grouped listbox: still one list the keys walk in order, which an app
// draws inline under headings or as a flyout per group, by its own CSS keyed on `data-active`.

import {
    type ItemKey,
    keepListed,
    keyerOf,
    type KeyOption,
    type LabelOption,
    pickedCells,
    writtenBy,
} from './itemKey.ts'
import { type LabelRun, labelRuns, needlesOf } from './labelRuns.ts'
import { type Listbox, listbox } from './listbox.ts'
import { type Live, live } from './live.ts'
import { madeId } from './madeId.ts'
import type { PlaceOptions } from './place.ts'
import { popoverOn } from './popover.ts'
import { type Bindable, bindable } from './reactive/bindable.ts'
import { busy, type Reactive, reactive, watch } from './reactive/index.ts'
import { reactiveOver } from './reactiveOver.ts'
import { openingEnd } from './roving.ts'
import { type Picked, toggled } from './Selection.ts'
import { withPart } from './withPart.ts'

/** What a combobox lists, how an item is told apart and written, the pick it holds, and where its popup opens. */
export type ComboboxOptions<
    Item,
    Multiple extends boolean = false,
> = PlaceOptions & {
    /** The input's id, for a `<label for>`; the list's and each option's ids are derived from it. One is made where none is given. */
    id?: string | undefined
    /** The items to pick from, narrowed to those whose label holds what was typed; a function is read live. */
    items?: Live<readonly Item[]> | undefined
    /** Finds the items for what was typed, in place of narrowing `items`: a handler call, or any async function. */
    search?(
        query: string,
    ):
        | readonly Item[]
        | PromiseLike<readonly Item[]>
        | Reactive<readonly Item[], unknown, unknown, unknown>
    /** 51.190 — an item for typed text no item listed or picked carries as its label, listed after the rest so a pick can add what is not there. */
    create?(text: string): Item
    /** 51.211 — the group an item is listed under: the list is the groups in the order their first item comes, each keeping its items' order. */
    group?(item: Item): string
    /** Milliseconds typing has to pause before `search` runs again. */
    debounce?: number | undefined
    /** 51.55 — whether it picks many: a pick adds an item or takes it out again. `false` by default. */
    multiple?: Multiple | undefined
    /** The pick, where the app holds it: a `Reactive` to read and set. Held by the parts, and handed back as `value`, where none is given. */
    value?: Bindable<Picked<Item, Multiple>> | undefined
} & KeyOption<Item> &
    LabelOption<Item>

/** A picked item's chip, where it picks many: the chip, and the button taking the item out (51.56). */
export type ComboboxChip = {
    /** The chip's attributes. */
    readonly chip: { readonly 'data-combobox-chip': '' }
    /** A button taking the item out. */
    readonly remove: {
        readonly type: 'button'
        readonly 'data-combobox-remove': ''
        readonly 'aria-label': string
        readonly onclick: () => void
    }
}

/** A group of the items listed, where `group` is given: its name, its items, the element around them, and its heading. */
export type ComboboxGroup<Item> = {
    /** What `group` answered for its items. */
    readonly name: string
    /** Its items listed, in order: what a keyed `{#for}` over `option` inside `group` walks. */
    readonly items: readonly Item[]
    /** The element around its options: `role="group"` named by its heading (51.214), `data-active` while it holds the active option (51.215). */
    readonly group: {
        readonly role: 'group'
        readonly 'aria-labelledby': string
        readonly 'data-combobox-group': ''
        readonly 'data-active': '' | undefined
    }
    /** The element naming it: a pointer resting on it makes its first option active (51.216). */
    readonly heading: {
        readonly id: string
        readonly role: 'presentation'
        readonly 'data-combobox-group-heading': ''
        readonly onpointermove: () => void
    }
}

/** The parts `combobox` hands back, each spread onto an element: `<li {...box.option(item)}>`. */
export type ComboboxParts<Item, Multiple extends boolean = false> = {
    /** The input's id, and the base of the list's and the options'. */
    readonly id: string
    /** The element around the field: `data-open` while the list is, `data-busy` while a search is out. */
    readonly root: {
        readonly 'data-combobox-root': ''
        readonly 'data-open': '' | undefined
        readonly 'data-busy': '' | undefined
    }
    /** The text field: its combobox role, its states, its keys, and the text it holds. */
    readonly input: {
        readonly id: string
        readonly type: 'text'
        readonly role: 'combobox'
        readonly 'data-combobox-input': ''
        readonly autocomplete: 'off'
        readonly 'aria-autocomplete': 'list'
        readonly 'aria-expanded': 'true' | 'false'
        readonly 'data-open': '' | undefined
        readonly 'aria-controls': string | undefined
        readonly 'aria-activedescendant': string | undefined
        readonly value: string
        readonly oninput: (event: Event) => void
        readonly onkeydown: (event: KeyboardEvent) => void
        readonly onclick: () => void
        readonly onblur: () => void
        readonly 'bind:element': (element: HTMLInputElement) => () => void
    }
    /** Whether the list is open, and so whether the popup is to be rendered; written, it opens or shuts it. */
    readonly open: Reactive<boolean>
    /** The element holding the list and `empty`, opened in the top layer against the input (51.57). */
    readonly popup: {
        readonly popover: 'manual'
        readonly 'data-combobox-popup': ''
        readonly onmousedown: (event: MouseEvent) => void
        readonly 'bind:element': (element: Element) => () => void
    }
    /** The list: its `listbox` role and id, multi-selectable where it picks many. */
    readonly listbox: Listbox<Item>['listbox'] & {
        readonly id: string
        readonly 'data-combobox-listbox': ''
        readonly 'aria-multiselectable': 'true' | undefined
    }
    /** The items listed for what was typed: what a keyed `{#for}` over `option` walks. */
    get items(): readonly Item[]
    /** The groups of `items`, where `group` is given; none otherwise (51.211, 51.213). `creating` is in none of them. */
    get groups(): readonly ComboboxGroup<Item>[]
    /** The item `create` answered for the typed text, listed last among `items`; `undefined` where none is listed (51.191). */
    get creating(): Item | undefined
    /** An item's option: its role, id, `aria-selected`, `data-active`, `data-selected`, and the press that picks it. */
    option(item: Item): ReturnType<Listbox<Item>['option']> & {
        readonly 'data-combobox-option': ''
    }
    /** An item's `label` in runs, each run of it the input's text is found in carrying the `match` part (51.106). */
    runs(item: Item): readonly LabelRun[]
    /** Whether nothing is listed with no search in flight: where `empty` is rendered. */
    get nothingFound(): boolean
    /** The element saying nothing matched: a status. */
    readonly empty: {
        readonly role: 'status'
        readonly 'data-combobox-empty': ''
    }
    /** The pick, read and set: the item, or every item where it picks many. */
    readonly value: Reactive<Picked<Item, Multiple>>
    /** The element holding the chips, where it picks many. */
    readonly chips: { readonly 'data-combobox-chips': '' }
    /** A picked item's chip and the button taking it out (51.56). */
    chip(item: Item): ComboboxChip
}

const NOTHING: readonly never[] = []
// 49.3 — the part a matched run of a label spreads.
const MATCH = { 'data-combobox-match': '' }

/** WAI-ARIA's combobox with a list popup, as parts to spread onto markup of one's own. */
export function combobox<Item, Multiple extends boolean = false>(
    options: ComboboxOptions<Item, Multiple>,
): ComboboxParts<Item, Multiple> {
    const { debounce } = options
    const id = options.id ?? madeId('combobox')
    // 49.11 — read where they are used; the id, the debounce and whether it picks many are
    // fixed for the life of the parts.
    const key = keyerOf(options)
    const label = (item: Item) => writtenBy(options.label, item)
    const many = options.multiple === true
    const value = (bindable(options.value) ??
        (many
            ? reactive<readonly Item[]>([])
            : reactive<Item | undefined>(undefined))) as Reactive<
        Item | undefined | readonly Item[]
    >

    // What was typed since the last pick or shut (51.26); the input shows the pick's label while nothing has been.
    const typed = reactive<string | undefined>(undefined)
    // 51.55 — the items picked, where it picks many; `undefined` where it picks one.
    const picks = reactive((): readonly Item[] | undefined =>
        many ? ((value.get() ?? []) as readonly Item[]) : undefined,
    )
    const query = reactive(() => {
        const text = typed.get()
        const one = value.get()
        if (text !== undefined) return text
        return picks.get() !== undefined || one === undefined
            ? ''
            : label(one as Item)
    })
    // 51.16, 51.106 — what the labels are narrowed by and marked with.
    const needles = reactive(() => needlesOf(query.get(), false))
    const open = reactive(false)
    // 51.57 — what the open list is placed against.
    const input = reactive<HTMLInputElement | undefined>(undefined)

    // 51.18 — the text the list is found for: the query, or under `debounce` the query once it has
    // stopped changing that long. A value the timer writes, rather than a window on the list, so the
    // list it held back keeps being served (51.19).
    let searchedFor: Reactive<string> = query
    if (debounce !== undefined) {
        const settled = reactive(query.peek() as string)
        watch(() => {
            const text = query.get()
            const timer = setTimeout(() => settled.set(text), debounce)
            return () => clearTimeout(timer)
        })
        searchedFor = settled
    }
    // Whether a search is out, or held back until the typing stops.
    const searching = (): boolean =>
        busy(found) || searchedFor.get() !== query.get()

    // Nothing is searched while the list is shut, and a search in flight keeps the last results listed.
    const found = reactive(() => {
        if (!open.get()) return NOTHING as readonly Item[]
        const text = searchedFor.get()
        const search = options.search
        if (search !== undefined) return search(text)
        const needle = needles.get()[0]
        const kept: Item[] = []
        for (const item of live(options.items) ?? NOTHING)
            if (needle === undefined || needle.test(label(item)))
                kept.push(item)
        return kept
    })

    // 51.190 — what was typed, made an item where nothing listed or picked carries it as its label.
    const creating = reactive((): Item | undefined => {
        const create = options.create
        if (create === undefined || !open.get()) return undefined
        const text = typed.get()?.trim()
        if (!text) return undefined
        const wanted = text.toLowerCase()
        for (const item of found.get() as readonly Item[])
            if (label(item).toLowerCase() === wanted) return undefined
        const one = value.get()
        for (const item of picks.get() ??
            (one === undefined ? NOTHING : [one as Item]))
            if (label(item).toLowerCase() === wanted) return undefined
        return create(text)
    })
    // 51.211 — the items found, gathered under their groups in the order each group's first item comes.
    const groups = reactive((): readonly ComboboxGroup<Item>[] => {
        const groupOf = options.group
        if (groupOf === undefined) return NOTHING
        const byName = new Map<string, Item[]>()
        for (const item of found.get() as readonly Item[]) {
            const name = groupOf(item)
            const held = byName.get(name)
            if (held === undefined) byName.set(name, [item])
            else held.push(item)
        }
        const made: ComboboxGroup<Item>[] = []
        for (const [name, items] of byName) {
            const parts = groupParts(name)
            made.push({
                name,
                items,
                group: parts.group,
                heading: parts.heading,
            })
        }
        // A long-lived list that has narrowed through many groups keeps the parts of those found.
        keepListed(partsByName, byName.size, () => byName.keys())
        return made
    })
    // The group each listed item is in, by its key.
    const groupOfKey = reactive(() => {
        const names = new Map<ItemKey, string>()
        for (const each of groups.get())
            for (const item of each.items) names.set(key(item), each.name)
        return names
    })
    // 51.212
    const listed = reactive((): readonly Item[] => {
        let kept = found.get() as readonly Item[]
        if (options.group !== undefined) {
            const ordered: Item[] = []
            for (const each of groups.get())
                for (const item of each.items) ordered.push(item)
            kept = ordered
        }
        const extra = creating.get() as Item | undefined
        return extra === undefined ? kept : [...kept, extra]
    })

    const list = listbox({
        id,
        items: listed,
        key,
        onpick: pick,
        onescape: dismiss,
    })

    // 51.215 — the group holding the active option; a group's `data-active` wakes only where this changes.
    const activeGroup = reactive((): string | undefined => {
        const current = list.active
        return current === undefined ? undefined : groupOfKey.get().get(current)
    })

    // A group's two parts, made once per name so a list narrowed and widened again spreads the same
    // records; its heading's id counts the names seen, a name being any text.
    const partsByName = new Map<
        string,
        Pick<ComboboxGroup<Item>, 'group' | 'heading'>
    >()
    let namesSeen = 0
    function groupParts(name: string) {
        let parts = partsByName.get(name)
        if (parts !== undefined) return parts
        const headingId = `${id}-group-${namesSeen++}`
        parts = {
            group: {
                role: 'group',
                'aria-labelledby': headingId,
                'data-combobox-group': '',
                get 'data-active'() {
                    return activeGroup.get() === name ? '' : undefined
                },
            },
            heading: {
                id: headingId,
                role: 'presentation',
                'data-combobox-group-heading': '',
                // 51.216
                onpointermove: () => {
                    if (activeGroup.peek() === name) return
                    for (const each of groups.peek() ?? NOTHING)
                        if (each.name === name) {
                            const first = each.items[0]
                            if (first !== undefined) list.activate(key(first))
                            return
                        }
                },
            },
        }
        partsByName.set(name, parts)
        return parts
    }

    // 51.217, 51.218 — PageDown and PageUp step to the first option of the next group or of the one
    // before, a group at a time where `group` is given.
    function stepGroup(event: KeyboardEvent): boolean {
        if (event.key !== 'PageDown' && event.key !== 'PageUp') return false
        const made = groups.peek() ?? NOTHING
        if (made.length === 0) return false
        event.preventDefault()
        const current = activeGroup.peek()
        let at = -1
        for (let index = 0; index < made.length; index++)
            if (made[index]!.name === current) at = index
        // From `creating`, in no group, PageUp steps to the last group and PageDown nowhere.
        const next =
            made[
                event.key === 'PageDown'
                    ? at === -1
                        ? made.length
                        : at + 1
                    : at === -1
                      ? made.length - 1
                      : at - 1
            ]
        const first = next?.items[0]
        if (first === undefined) return true
        list.activate(key(first))
        globalThis.document
            ?.getElementById(list.idOf(key(first)))
            ?.scrollIntoView?.({ block: 'nearest' })
        return true
    }

    function write(text: string) {
        typed.set(text)
        open.set(true)
    }

    // 49.19 — a refused write leaves the typed text and the list as they stood.
    function pick(item: Item) {
        const held = picks.peek()
        if (held === undefined) {
            if (value.set(item) !== undefined) return
            typed.set(undefined)
            open.set(false)
            return
        }
        if (value.set(toggled(held, item, key)) !== undefined) return
        typed.set(undefined)
    }

    function unpick(item: Item) {
        const removed = key(item)
        value.set((picks.peek() ?? []).filter((each) => key(each) !== removed))
    }

    // 51.27, 51.29 — typed text is only ever a query, so shutting the list drops it and the input
    // shows the pick again.
    function shut() {
        typed.set(undefined)
        open.set(false)
    }

    function dismiss() {
        if (open.peek()) shut()
        else {
            // 51.55 — what is picked into an array is taken out one at a time, never by Escape.
            if (
                picks.peek() === undefined &&
                value.set(undefined) !== undefined
            )
                return
            typed.set(undefined)
        }
    }

    // 51.92 — a press opens a shut list and shuts an open one, as a press on a `popover`'s trigger does
    // (50.59). A press is a click, never focus: Tab reaching the input opens nothing. A search opens
    // only once there is text to search for, since nothing has been searched yet.
    function press() {
        if (open.peek()) {
            open.set(false)
            return
        }
        if (options.search !== undefined && query.peek() === '') return
        open.set(true)
    }

    function keydown(event: KeyboardEvent) {
        if (event.isComposing) return
        // Home and End move the caret in the text, not the active option.
        if (event.key === 'Home' || event.key === 'End') return
        // 51.93 — Alt with an arrow opens or shuts the list and never steps its active option.
        if (
            event.altKey &&
            (event.key === 'ArrowDown' || event.key === 'ArrowUp')
        ) {
            event.preventDefault()
            if (event.key === 'ArrowDown') open.set(true)
            else if (open.peek()) open.set(false)
            return
        }
        // 51.28 — an Escape with nothing to shut or clear is left to whatever holds the input: a
        // `<dialog>` cancels only on an Escape no one prevented.
        if (event.key === 'Escape' && !open.peek() && query.peek() === '')
            return
        // 51.56 — Backspace in an empty input takes out the last item picked.
        const held = picks.peek()
        if (
            event.key === 'Backspace' &&
            query.peek() === '' &&
            held !== undefined
        ) {
            const last = held.at(-1)
            if (last !== undefined) unpick(last)
            return
        }
        if (!open.peek() && openingEnd(event.key, 'vertical') !== undefined) {
            event.preventDefault()
            open.set(true)
            return
        }
        if (open.peek() && stepGroup(event)) return
        list.onkeydown(event)
    }

    const pickedKeys = reactive(() => {
        const held = picks.get()
        const one = value.get()
        const keys = new Set<ItemKey>()
        if (held !== undefined) for (const each of held) keys.add(key(each))
        else if (one !== undefined) keys.add(key(one as Item))
        return keys
    })
    // 51.192 — an option's own answer to whether it is picked, pruned to the keys listed.
    const isPicked = pickedCells(
        pickedKeys,
        () => (listed.peek() ?? NOTHING).length,
        () => {
            const keys: ItemKey[] = []
            for (const item of listed.peek() ?? NOTHING) keys.push(key(item))
            return keys
        },
    )

    return {
        id,
        root: {
            'data-combobox-root': '',
            get 'data-open'() {
                return open.get() ? '' : undefined
            },
            get 'data-busy'() {
                return open.get() && searching() ? '' : undefined
            },
        },
        input: {
            id,
            type: 'text',
            role: 'combobox',
            'data-combobox-input': '',
            autocomplete: 'off',
            'aria-autocomplete': 'list',
            get 'aria-expanded'() {
                return open.get() ? 'true' : 'false'
            },
            // 49.17
            get 'data-open'() {
                return open.get() ? '' : undefined
            },
            get 'aria-controls'() {
                return open.get() ? `${id}-listbox` : undefined
            },
            get 'aria-activedescendant'() {
                return open.get() ? list.activeId : undefined
            },
            // 32.113 — the field's text, kept written into its property once it is typed in too.
            get value() {
                return query.get()
            },
            oninput: (event: Event) =>
                write((event.currentTarget as HTMLInputElement).value),
            onkeydown: keydown,
            onclick: press,
            onblur: shut,
            'bind:element': (element: HTMLInputElement) => {
                input.set(element)
                return () => input.set(undefined)
            },
        },
        // The list is open for the popup once there is an input to open it against.
        open: reactiveOver(
            () => open.get() && input.get() !== undefined,
            (next: boolean) => open.set(next),
        ),
        popup: {
            popover: 'manual',
            'data-combobox-popup': '',
            onmousedown: (event: MouseEvent) => event.preventDefault(),
            'bind:element': (element: Element) =>
                popoverOn(input.peek() as HTMLInputElement, options)(element),
        },
        // 49.18 — the listbox's own part, with the id the input's `aria-controls` names.
        listbox: withPart({}, list.listbox, {
            id: `${id}-listbox`,
            'data-combobox-listbox': '',
            // Its own listbox picks one at a time; the combobox's picks are many where it says so.
            get 'aria-multiselectable'(): 'true' | undefined {
                return many ? 'true' : undefined
            },
        }),
        get items() {
            return listed.get() as readonly Item[]
        },
        get groups() {
            return groups.get() as readonly ComboboxGroup<Item>[]
        },
        get creating() {
            return creating.get() as Item | undefined
        },
        option: (item) => {
            const picked = isPicked(key(item))
            return withPart(
                list.option(item),
                {
                    'data-combobox-option': '',
                    get 'data-selected'() {
                        return picked.get() ? '' : undefined
                    },
                },
                // 51.55 — where it picks many, what is selected is what is picked, as `select` says it.
                many
                    ? {
                          get 'aria-selected'() {
                              return picked.get() ? 'true' : 'false'
                          },
                      }
                    : {},
            )
        },
        runs: (item) => labelRuns(label(item), needles.get(), MATCH),
        get nothingFound() {
            return !searching() && listed.get().length === 0
        },
        empty: { role: 'status', 'data-combobox-empty': '' },
        value: value as Reactive<Picked<Item, Multiple>>,
        chips: { 'data-combobox-chips': '' },
        chip: (item) => ({
            chip: { 'data-combobox-chip': '' },
            remove: {
                type: 'button',
                'data-combobox-remove': '',
                'aria-label': `Remove ${label(item)}`,
                onclick: () => unpick(item),
            },
        }),
    }
}

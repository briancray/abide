// 50.28-50.32, 50.37-50.40, 50.57, 50.58, 50.77-50.82, 50.88 — A BUTTON AND THE ACTIONS IT OPENS: WAI-ARIA's
// menu button, as parts an app spreads onto elements of its own. The menu opens in a `popover` of its
// own (50.37): the popover places it, shows it and closes it on a press outside, and the menu is the
// keyboard over its items and what a pick does. Each part is the popover's with the menu's laid over it,
// so an app spreads one per element.
//
// A SUBMENU IS A MENU WHOSE TRIGGER IS ANOTHER MENU'S ITEM, found by where that trigger stands rather
// than handed: the menus stand on `dismissible`'s stack in the order they opened, so a press in the
// submenu stops short of the menu it opened from, and each menu's keys are its own focus's.

import { type Live, live } from './live.ts'
import { madeId } from './madeId.ts'
import {
    popoverLayer,
    type PopoverOptions,
    type PopoverParts,
} from './popover.ts'
import { type Reactive, reactive } from './reactive/index.ts'
import { inGroup, join } from './register.ts'
import { openingEnd, roving, typeahead } from './roving.ts'
import { withPart } from './withPart.ts'

/** Where a menu opens and what opens and closes it, as a `popover` takes them, and the menus it switches between. */
export type MenuOptions = PopoverOptions & {
    /** The menus sharing this name switch between each other: a pointer on another's trigger, or ArrowLeft and ArrowRight, opens it while one of them is open. A function is read live. */
    group?: Live<string | undefined> | undefined
}

/** The parts `menu` hands back, each spread onto an element: `<button {...actions.trigger}>`. */
export type Menu = {
    /** The base its parts' ids are derived from. */
    readonly id: string
    /** The trigger's attributes and listeners: a button that opens and closes the menu, and that it is placed against. */
    readonly trigger: PopoverParts['trigger'] & {
        readonly 'data-menu-trigger': ''
        readonly 'aria-haspopup': 'menu'
        readonly onkeydown: (event: KeyboardEvent) => void
    }
    /** An element the menu is placed against that does not open it, for a menu opened by writing `open`. */
    readonly anchor: PopoverParts['anchor'] & {
        readonly 'data-menu-anchor': ''
    }
    /** The menu's attributes and listeners; its children carrying a menu item role are its items. */
    readonly menu: PopoverParts['popover'] & {
        readonly 'aria-labelledby': string
        readonly role: 'menu'
        readonly 'data-menu': ''
        readonly 'data-from': 'start' | 'end' | undefined
        readonly 'data-to': 'start' | 'end' | undefined
        readonly ontoggle: (event: Event) => void
        readonly onkeydown: (event: KeyboardEvent) => void
        readonly onclick: {
            readonly capture: true
            readonly handleEvent: (event: MouseEvent) => void
        }
    }
    /** A menu item's attributes: an action, whose pick closes the menu. */
    readonly item: { readonly role: 'menuitem'; readonly 'data-menu-item': '' }
    /** Whether the menu is open — the `open` it was handed, or one of its own. */
    readonly open: Reactive<boolean>
}

// 50.57 — every menu standing, so a group finds its members: one list per request on a server, as
// every `reactive` without `global` is (11.32), and a menu is a member for as long as its setup stands.
type Member = {
    group(): string | undefined
    /** Its trigger, whose place in the document orders its group. */
    element(): HTMLElement | null
    isOpen(): boolean
    /** Whether focus is in its menu. */
    holdsFocus(): boolean
    /** Opens it, then has `leave` close the one it switched from — both or neither (49.19). */
    switchTo(
        from: 'start' | 'end',
        focused: Focus,
        pointer: boolean,
        leave: () => boolean,
    ): void
    /** Marks it leaving toward `to`, and closes it; false where its `open` refused. */
    leaving(to: 'start' | 'end'): boolean
    /** The id of its menu, by which a submenu finds the menu its trigger is an item of. */
    menuId: string
    /** The menu its trigger is an item of, where it is a submenu. */
    parent(): Member | undefined
    hide(): boolean
    closeToTrigger(): void
    /** 50.57 — opens the groupmate a step away, where it is in a group of two or more. */
    switchBy(step: 1 | -1): boolean
}
const members = reactive<readonly Member[]>([])

// Where focus goes as a menu opens: its first item, its last, or nowhere (50.28).
type Focus = 'first' | 'last' | 'none'

// 50.29 — the items the keys walk and a click picks.
const ITEM =
    ':is([role=menuitem],[role=menuitemcheckbox],[role=menuitemradio]):not([disabled]):not([aria-disabled=true])'

// 50.78 — whether `item` is `list`'s own rather than an item of a submenu standing inside it.
const isOwnItem = (list: Element | null, item: Element): boolean => {
    const holder = item.parentElement?.closest('[role=menu]')
    return holder == null || holder === list || !list?.contains(holder)
}

/** WAI-ARIA's menu button: a trigger and the menu it opens, as parts to spread. */
export function menu(options: MenuOptions = {}): Menu {
    // 50.37 — the popover it opens in, under a menu's own placement defaults. Hydration runs setup again
    // (41.6), and every attribute naming one is bound to it, so the ids are rewritten together; the
    // popover's own check (49.7) covers every id the menu names.
    const layer = popoverLayer({
        ...options,
        id: options.id ?? madeId('menu'),
        align: () => live(options.align) ?? 'start',
        offset: () => live(options.offset) ?? 4,
    })
    const { open } = layer
    const menuId = layer.id
    const triggerId = layer.trigger.id
    const menuOf = () => document.getElementById(menuId)
    const triggerOf = () => document.getElementById(triggerId)
    const typedTo = typeahead()

    // 50.29, 50.78 — a submenu's items are its own, wherever it stands.
    const items = (): HTMLElement[] => {
        const list = menuOf()
        if (list === null) return []
        const listed: HTMLElement[] = []
        for (const item of list.querySelectorAll<HTMLElement>(ITEM))
            if (isOwnItem(list, item)) listed.push(item)
        return listed
    }
    // 50.77 — the arrow toward the side it opens on, and the one back toward its trigger, where it opens
    // to a side; neither where it opens above or below.
    const sideways = ():
        readonly [toward: string, back: string] | undefined => {
        const side = live(options.side)
        return side === 'right'
            ? ['ArrowRight', 'ArrowLeft']
            : side === 'left'
              ? ['ArrowLeft', 'ArrowRight']
              : undefined
    }

    // Read as the popover opens, then put back: an opening nothing here asked for focuses as 50.28
    // has it for how the popover opened.
    let focusOnOpen: Focus | undefined
    // 50.58 — the side the menu a group switched from stood on, and the side the one it switched to
    // stands on, for a transition to read.
    const cameFrom = reactive<'start' | 'end' | undefined>(undefined)
    const goingTo = reactive<'start' | 'end' | undefined>(undefined)

    const isOpen = (): boolean => open.peek() === true
    const show = (focused: Focus, pointer: boolean): boolean => {
        if (isOpen()) return true
        focusOnOpen = focused
        // 50.56 — a pointer switching menus opened this one, so a leave closes it.
        if (layer.show(pointer ? 'hover' : undefined)) return true
        focusOnOpen = undefined
        return false
    }
    const hide = layer.hide
    // 50.31 — a pick or an Escape closes the menu and hands focus back to its trigger.
    const closeToTrigger = layer.hideToAnchor

    const self: Member = {
        menuId,
        parent: () => {
            const holder = triggerOf()?.parentElement?.closest('[role=menu]')
            if (holder == null) return undefined
            for (const mate of members.peek() ?? [])
                if (mate.menuId === holder.id) return mate
            return undefined
        },
        hide,
        closeToTrigger,
        switchBy: (step) => {
            const group = self.group()
            if (group === undefined) return false
            const mates = inGroup(members, group)
            const at = mates.indexOf(self)
            if (mates.length < 2 || at === -1) return false
            const to = mates[(at + step + mates.length) % mates.length]
            ;(to as Member).switchTo(
                step === 1 ? 'start' : 'end',
                'first',
                false,
                () => self.leaving(step === 1 ? 'end' : 'start'),
            )
            return true
        },
        group: () => live(options.group),
        element: triggerOf,
        isOpen,
        holdsFocus: () => menuOf()?.contains(document.activeElement) === true,
        switchTo: (from, focused, pointer, leave) => {
            const wasOpen = isOpen()
            if (!show(focused, pointer)) return
            if (leave()) {
                cameFrom.set(from)
                return
            }
            if (wasOpen) return
            focusOnOpen = undefined
            hide()
        },
        leaving: (to) => {
            const was = goingTo.peek()
            goingTo.set(to)
            if (hide()) return true
            goingTo.set(was)
            return false
        },
    }
    join(members, self)
    /** The menu no other is a submenu of, this one's or the one it was opened from at last. */
    const outermost = (): Member => {
        let at = self
        for (let up = at.parent(); up !== undefined; up = up.parent()) at = up
        return at
    }
    /** Opens this menu from the open groupmate `from`, each marked with the side the other stands on. */
    const switchIn = (from: Member, focused: Focus): void => {
        // A pointer on a trigger is the one switch that comes here; the keys switch in the menu's own.
        const mates = inGroup(members, self.group() as string)
        const ahead = mates.indexOf(self) > mates.indexOf(from)
        self.switchTo(ahead ? 'start' : 'end', focused, true, () =>
            from.leaving(ahead ? 'end' : 'start'),
        )
    }

    // The popover's own state is the truth: every way it opens or closes arrives here, its trigger, a
    // press outside and the app writing `open` as much as this menu's writes.
    const toggled = (event: Event): void => {
        if ((event as ToggleEvent).newState === 'open') {
            goingTo.set(undefined)
            const by = layer.openedBy()
            const focused =
                focusOnOpen ??
                (by === 'hover' || by === 'focus' ? 'none' : 'first')
            if (focused !== 'none') {
                const listed = items()
                listed[focused === 'first' ? 0 : listed.length - 1]?.focus()
            }
            focusOnOpen = undefined
            return
        }
        cameFrom.set(undefined)
        // 50.80
        for (const mate of members.peek() ?? [])
            if (mate !== self && mate.parent() === self) mate.hide()
    }

    // The popover's trigger with the menu's laid over it; a pointer entering is the popover's where
    // no groupmate is open.
    const rest = layer.trigger.onpointerenter
    const trigger: Menu['trigger'] = withPart({}, layer.trigger, {
        'data-menu-trigger': '',
        'aria-haspopup': 'menu',
        // 50.32, 50.77
        onkeydown: (event: KeyboardEvent) => {
            const toSide = sideways()
            const end =
                toSide === undefined
                    ? openingEnd(event.key, 'vertical')
                    : event.key === toSide[0]
                      ? 'first'
                      : undefined
            if (end === undefined) return
            event.preventDefault()
            show(end, false)
        },
        // 50.57 — a groupmate open switches to this one at once; else the popover's rest (50.55).
        onpointerenter: (event: PointerEvent) => {
            const group = self.group()
            if (
                event.pointerType !== 'touch' &&
                !isOpen() &&
                group !== undefined
            ) {
                const openMate = inGroup(members, group).find(
                    (mate) => mate !== self && mate.isOpen(),
                )
                if (openMate !== undefined) {
                    // Focus in the menu leaving goes to the one arriving, or it would fall to the page.
                    switchIn(openMate, openMate.holdsFocus() ? 'first' : 'none')
                    return
                }
            }
            rest(event)
        },
    } as const)

    // 50.38 — the popover's part with the menu's laid over it.
    const list: Menu['menu'] = withPart({}, layer.popover, {
        'aria-labelledby': triggerId,
        role: 'menu',
        'data-menu': '',
        get 'data-from'() {
            return cameFrom.get()
        },
        get 'data-to'() {
            return goingTo.get()
        },
        ontoggle: toggled,
        onkeydown: (event: KeyboardEvent) => {
            // 50.81 — a key a submenu standing inside it took.
            if (event.defaultPrevented) return
            const toSide = sideways()
            // 50.31, 50.77
            if (event.key === 'Escape' || event.key === toSide?.[1]) {
                // Kept from `dismissible`'s stack (53.14), whose Escape closes the top layer rather
                // than the menu focus is in.
                event.preventDefault()
                closeToTrigger()
                return
            }
            // 50.82
            if (event.key === 'Tab') return outermost().hide()
            // 50.57 — ArrowLeft and ArrowRight open the groupmate before and after the outermost menu.
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                if (outermost().switchBy(event.key === 'ArrowRight' ? 1 : -1))
                    event.preventDefault()
                return
            }
            const listed = items()
            const at = listed.indexOf(document.activeElement as HTMLElement)
            const roved = roving(event.key, 'vertical', () => [
                at,
                listed.length,
            ])
            const next =
                roved === -1
                    ? typedTo(event, at, listed.length, (index) =>
                          (listed[index]?.textContent ?? '').trim(),
                      )
                    : roved
            if (next === -1) return
            event.preventDefault()
            listed[next]?.focus()
        },
        // 50.31, 50.39 — a pick closes the menu and hands focus back; a checkbox or radio item
        // changes its state with the menu left open. CAPTURED, so the item is read as the click
        // found it: an item's own handler can disable the item it picked — a stage moved to is
        // the one no longer offered — and read after it, the pick is no item at all.
        onclick: {
            capture: true,
            handleEvent: (event: MouseEvent) => {
                if (!(event.target instanceof Element)) return
                const item = event.target.closest(ITEM)
                // 50.78, 50.79 — a submenu's item is its own to answer, and an item opening a submenu
                // opens it.
                if (
                    item === null ||
                    !isOwnItem(menuOf(), item) ||
                    item.getAttribute('role') !== 'menuitem' ||
                    item.hasAttribute('aria-haspopup')
                )
                    return
                outermost().closeToTrigger()
            },
        },
    } as const)

    return {
        id: menuId,
        trigger,
        anchor: withPart({}, layer.anchor, { 'data-menu-anchor': '' } as const),
        menu: list,
        // 50.88
        item: { role: 'menuitem', 'data-menu-item': '' },
        open,
    }
}

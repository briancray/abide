// THE NATIVE APP'S MENU BAR (38.88), built as an `NSMenu` from what `menuBar.ts` answers.

import { FFIType } from 'bun:ffi'

import type { NativeMenuItem } from '#shared/menuItem.ts'

import {
    definedClass,
    type Id,
    nsString,
    objcClass,
    selector,
    send,
    sendFlag,
    sendNumber,
    sendTyped,
} from './appKit.ts'
import { EVENT_MODIFIER } from './EVENT_MODIFIER.ts'
import { menuShortcut } from './menuShortcut.ts'
import type { MenuChoice } from './windowDriver.ts'

// 38.89 — A ROLE AppKit ALREADY ANSWERS is sent down the responder chain, so `copy` copies whatever
// holds the selection and is grayed where nothing does. The rest are the launcher's own.
const RESPONDER_ROLES: Partial<
    Record<NonNullable<MenuChoice['role']>, string>
> = {
    about: 'orderFrontStandardAboutPanel:',
    hide: 'hide:',
    hideOthers: 'hideOtherApplications:',
    showAll: 'unhideAllApplications:',
    quit: 'terminate:',
    close: 'performClose:',
    undo: 'undo:',
    redo: 'redo:',
    cut: 'cut:',
    copy: 'copy:',
    paste: 'paste:',
    selectAll: 'selectAll:',
    fullscreen: 'toggleFullScreen:',
    minimize: 'performMiniaturize:',
    zoom: 'performZoom:',
    front: 'arrangeInFront:',
}

// What each launcher-handled item fires, by the tag its `NSMenuItem` carries.
let chosen: MenuChoice[] = []
let onChoice: (item: MenuChoice) => void = () => {}
let target: Id = null

/**
 * Builds `menu` as the application's menu bar; `choose` is handed each item AppKit does not answer
 * itself when it is picked, in it and in `extra` — the menu bar extra's menu (38.170), built in the
 * same pass so both number their items from one list, and answered built.
 */
export function installMenu(
    menu: NativeMenuItem[],
    choose: (item: MenuChoice) => void,
    extra: NativeMenuItem[] | undefined,
): Id {
    target ??= send(
        definedClass('AbideMenuTarget', {
            'choose:': {
                types: 'v@:@',
                args: [FFIType.ptr],
                returns: FFIType.void,
                run: (item: Id) => {
                    const picked =
                        chosen[
                            Number(
                                sendTyped(
                                    item,
                                    'tag',
                                    [],
                                    FFIType.i64,
                                ) as bigint,
                            )
                        ]
                    if (picked !== undefined) onChoice(picked)
                },
            },
        }),
        'new',
    )
    chosen = []
    onChoice = choose
    const bar = send(objcClass('NSMenu'), 'new')
    for (const item of menu) send(bar, 'addItem:', menuItem(item))
    send(
        send(objcClass('NSApplication'), 'sharedApplication'),
        'setMainMenu:',
        bar,
    )
    if (extra === undefined) return null
    const built = send(objcClass('NSMenu'), 'new')
    for (const item of extra) send(built, 'addItem:', menuItem(item))
    return built
}

// 38.383 — AppKit takes ⌘+ as typed, Shift held, and leaves a plain ⌘= to nobody, so an item on `+`
// has a hidden one beside it on `=`.
function unshiftedPlus(item: NativeMenuItem): Id | undefined {
    if (item === 'separator' || item.items !== undefined) return undefined
    const { keyEquivalent, modifiers } = menuShortcut(item.key)
    if (keyEquivalent !== '+' || (modifiers & EVENT_MODIFIER.SHIFT) !== 0)
        return undefined
    const built = menuItem(item)
    send(built, 'setKeyEquivalent:', nsString('='))
    sendFlag(built, 'setHidden:', true)
    sendFlag(built, 'setAllowsKeyEquivalentWhenHidden:', true)
    return built
}

function menuItem(item: NativeMenuItem): Id {
    if (item === 'separator')
        return send(objcClass('NSMenuItem'), 'separatorItem')
    const { keyEquivalent, modifiers } = menuShortcut(item.key)
    const responder =
        item.role === undefined ? undefined : RESPONDER_ROLES[item.role]
    const built = send(
        send(objcClass('NSMenuItem'), 'alloc'),
        'initWithTitle:action:keyEquivalent:',
        nsString(item.label),
        null,
        nsString(keyEquivalent),
    )
    sendNumber(built, 'setKeyEquivalentModifierMask:', modifiers, FFIType.u64)
    if (item.items !== undefined) {
        const submenu = send(
            send(objcClass('NSMenu'), 'alloc'),
            'initWithTitle:',
            nsString(item.label),
        )
        for (const child of item.items) {
            send(submenu, 'addItem:', menuItem(child))
            const unshifted = unshiftedPlus(child)
            if (unshifted !== undefined) send(submenu, 'addItem:', unshifted)
        }
        send(built, 'setSubmenu:', submenu)
        return built
    }
    if (responder !== undefined) {
        send(built, 'setAction:', selector(responder))
        return built
    }
    send(built, 'setAction:', selector('choose:'))
    send(built, 'setTarget:', target)
    sendNumber(built, 'setTag:', chosen.length)
    chosen.push(item)
    return built
}

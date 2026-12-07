import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount, settled } from '@abide/harness/abide'

import Menubar from './Menubar.abide'
import VerticalMenubar from './VerticalMenubar.abide'

const bar = () => document.querySelector('[role=menubar]') as HTMLElement
const triggers = () =>
    [...bar().querySelectorAll('[role=menuitem]')] as HTMLElement[]
const trigger = (text: string) =>
    triggers().find((each) => each.textContent === text) as HTMLElement
const open = () =>
    [...document.querySelectorAll('[role=menu]')].filter((each) =>
        each.matches(':popover-open'),
    )
const focused = () => document.activeElement?.textContent
function key(name: string) {
    ;(document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', {
            key: name,
            bubbles: true,
            cancelable: true,
        }),
    )
    flushSync()
}

// 51.189 — A MENUBAR'S ITEMS ARE MENU ITEMS, each opening its menu, and the bar is one tab stop.
// THE REVERT: give a menubar's item no role, and its triggers read as buttons.
test('a menubar holds menu items opening menus, one of them a tab stop', async () => {
    using _bar = await mount(Menubar({}))
    await settled()
    expect(bar().getAttribute('aria-label')).toBe('Menus')
    expect(triggers().map((each) => each.textContent)).toEqual(['File', 'View'])
    expect(trigger('File').getAttribute('aria-haspopup')).toBe('menu')
    expect(triggers().map((each) => each.getAttribute('tabindex'))).toEqual([
        '0',
        '-1',
    ])
})

// 50.57, 50.31 — WHILE ONE IS OPEN, THE ARROWS ACROSS SWITCH TO THE NEXT MENU, and Escape hands focus
// back to the bar at that menu's item, which Tab then reaches. THE REVERT: hand the menus no `group`,
// and ArrowRight in the open menu switches to nothing.
test('an open menu switches to the next on ArrowRight, and Escape returns to the bar', async () => {
    using _bar = await mount(Menubar({}))
    await settled()
    trigger('File').focus()
    key('ArrowDown')
    expect(focused()).toBe('New')
    key('ArrowRight')
    expect(open().length).toBe(1)
    expect(trigger('View').getAttribute('aria-expanded')).toBe('true')
    expect(focused()).toBe('Zoom in')
    key('Escape')
    expect(open().length).toBe(0)
    expect(document.activeElement).toBe(trigger('View'))
    expect(triggers().map((each) => each.getAttribute('tabindex'))).toEqual([
        '-1',
        '0',
    ])
})

// 50.32, 51.187 — DOWN A VERTICAL MENUBAR, ArrowDown walks the bar and ArrowRight opens the menu to
// the right of the item focused. THE REVERT: open on ArrowDown whatever the side, and ArrowDown on
// File opens its menu rather than reaching View.
test('ArrowDown walks a vertical menubar, and ArrowRight opens a menu', async () => {
    using _bar = await mount(VerticalMenubar({}))
    await settled()
    trigger('File').focus()
    key('ArrowDown')
    expect(focused()).toBe('View')
    expect(open().length).toBe(0)
    key('ArrowRight')
    expect(trigger('View').getAttribute('aria-expanded')).toBe('true')
    expect(focused()).toBe('Zoom in')
})

// 50.77 — ARROWLEFT, BACK TOWARD THE BAR, CLOSES A MENU OPENING TO THE RIGHT and hands focus to its
// item. THE REVERT: drop the arrow back from the menu's keys, and ArrowLeft switches to File's menu.
test('ArrowLeft closes a menu opening to the right, back to the bar', async () => {
    using _bar = await mount(VerticalMenubar({}))
    await settled()
    trigger('View').focus()
    key('ArrowRight')
    key('ArrowLeft')
    expect(open().length).toBe(0)
    expect(document.activeElement).toBe(trigger('View'))
})

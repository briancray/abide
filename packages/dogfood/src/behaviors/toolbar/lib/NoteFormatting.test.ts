import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount, settled } from '@abide/harness/abide'

import { press } from '../../../../tests/driveExamples.ts'
import KeepAFieldsKeys from './KeepAFieldsKeys.abide'
import NoteFormatting from './NoteFormatting.abide'

const bar = () => document.querySelector('[role=toolbar]') as HTMLElement
const items = () =>
    [...bar().querySelectorAll('[data-toolbar-item]')] as HTMLElement[]
const named = (text: string) =>
    items().find(
        (item) =>
            (item.textContent || item.getAttribute('aria-label')) === text,
    ) as HTMLElement
const stops = () =>
    items()
        .filter((item) => item.getAttribute('tabindex') === '0')
        .map((item) => item.textContent || item.getAttribute('aria-label'))
// Items register as they bind, and settle the tab stop a microtask after.

// 51.185, 51.186 — A TOOLBAR NAMED BY `label` IS ONE TAB STOP: its first item, every other out of
// the tab order. THE REVERT: leave every item's `tabindex` alone, and three are tab stops.
test('the toolbar is one tab stop, at its first item', async () => {
    using _toolbar = await mount(NoteFormatting({}))
    await settled()
    expect(bar().getAttribute('aria-label')).toBe('Note formatting')
    expect(bar().getAttribute('aria-orientation')).toBe('horizontal')
    expect(stops()).toEqual(['Bold'])
    expect(items().map((item) => item.getAttribute('tabindex'))).toEqual([
        '0',
        '-1',
        '-1',
    ])
})

// 51.187 — THE ARROWS MOVE FOCUS between its items, going round the ends, and Home and End reach the
// first and the last; the item focused is the tab stop. THE REVERT: hand it `wrap: false`, and ArrowRight
// from Link leaves focus on Link.
test('the arrow keys move focus along the items, round the ends', async () => {
    using _toolbar = await mount(NoteFormatting({}))
    await settled()
    named('Bold').focus()
    press('ArrowRight', { on: named('Bold') })
    expect(document.activeElement?.textContent).toBe('Italic')
    expect(stops()).toEqual(['Italic'])
    press('End', { on: named('Italic') })
    expect(document.activeElement?.textContent).toBe('Link')
    press('ArrowRight', { on: named('Link') })
    expect(document.activeElement?.textContent).toBe('Bold')
    press('ArrowLeft', { on: named('Bold') })
    expect(document.activeElement?.textContent).toBe('Link')
    press('Home', { on: named('Link') })
    expect(document.activeElement?.textContent).toBe('Bold')
})

// 51.186 — FOCUS REACHING AN ITEM ANY WAY makes it the tab stop, so Tab comes back to it. THE
// REVERT: drop `onfocusin`, and a click leaves the tab stop on Bold.
test('the item focused last is the one Tab comes back to', async () => {
    using _toolbar = await mount(NoteFormatting({}))
    await settled()
    named('Italic').focus()
    flushSync()
    expect(stops()).toEqual(['Italic'])
})

// 51.188 — A KEY TYPED INTO A FIELD IS THE FIELD'S: the arrows in Link move its caret. THE REVERT:
// rove on every arrow, and ArrowLeft in Link moves focus to Bold.
test('a field keeps its arrow keys', async () => {
    using _toolbar = await mount(KeepAFieldsKeys({}))
    await settled()
    const link = named('Link')
    link.focus()
    expect(press('ArrowLeft', { on: link })).toBe(false)
    expect(document.activeElement).toBe(link)
    press('ArrowRight', { on: named('Bold') })
    expect(document.activeElement).toBe(link)
})

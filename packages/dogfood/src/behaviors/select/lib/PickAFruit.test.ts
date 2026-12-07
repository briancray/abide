import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import PickAFruit from './PickAFruit.abide'
import PickSeveral from './PickSeveral.abide'
import SubmitWithAForm from './SubmitWithAForm.abide'

const trigger = () => document.querySelector('[role=combobox]') as HTMLElement
const shown = () => trigger().textContent?.trim()
const options = () =>
    [...document.querySelectorAll('[role=option]')].map((option) => ({
        fruit: option.textContent,
        active: option.hasAttribute('data-active'),
    }))
const active = () => options().find((option) => option.active)?.fruit
const isOpen = () => document.querySelector('[role=listbox]') !== null

function press(key: string): boolean {
    const event = new KeyboardEvent('keydown', {
        key,
        cancelable: true,
        bubbles: true,
    })
    trigger().dispatchEvent(event)
    flushSync()
    return event.defaultPrevented
}

test('ArrowDown opens the list on the first fruit, and Enter picks the active one — 51.194, 51.195, 51.197, 51.203', async () => {
    using _select = await mount(PickAFruit({}))
    expect([isOpen(), shown()]).toEqual([false, 'none'])
    press('ArrowDown')
    expect(options()).toEqual([
        { fruit: 'Apple', active: true },
        { fruit: 'Banana', active: false },
        { fruit: 'Cherry', active: false },
    ])
    press('ArrowDown')
    expect(trigger().getAttribute('aria-activedescendant')).toBe(
        document.querySelectorAll('[role=option]')[1]?.id ?? null,
    )
    press('Enter')
    expect([isOpen(), shown()]).toEqual([false, 'Banana'])
})

// 51.194 — THE LIST OPENS ON WHAT IS PICKED. THE REVERT: open on `undefined` in `select`'s
// `openOn` — the first fruit is active, `Apple` where `Banana` was picked.
test('the list opens with the picked fruit active, and Home and End open it at either end', async () => {
    using _select = await mount(PickAFruit({}))
    press('ArrowDown')
    press('End')
    press('ArrowUp')
    press(' ')
    expect(shown()).toBe('Banana')
    press('ArrowDown')
    expect(active()).toBe('Banana')
    press('Escape')
    press('Home')
    expect(active()).toBe('Apple')
    press('Escape')
    press('End')
    expect(active()).toBe('Cherry')
})

// 51.196 — A LETTER MOVES TO THE FRUIT IT STARTS, opening a shut list, and never narrows it.
// THE REVERT: drop the typeahead from `select`'s shut keys, and `b` opens nothing.
test('typing a letter opens the list on the fruit it starts', async () => {
    using _select = await mount(PickAFruit({}))
    press('b')
    expect(options()).toHaveLength(3)
    expect(active()).toBe('Banana')
    press('Enter')
    expect(shown()).toBe('Banana')
})

// 51.198 — ESCAPE SHUTS AND KEEPS THE PICK, and a shut list leaves Escape to the page. THE REVERT:
// hand a shut Escape to the list, and the second one is prevented, so a `<dialog>` never cancels.
test('Escape shuts the list without picking, then is left to the page', async () => {
    using _select = await mount(PickAFruit({}))
    press('c')
    press('Enter')
    press('ArrowDown')
    press('ArrowUp')
    expect(press('Escape')).toBe(true)
    expect([isOpen(), shown()]).toEqual([false, 'Cherry'])
    expect(press('Escape')).toBe(false)
})

// THE REVERT: open the list on focus in `select`'s trigger, and the first `isOpen()` reads true.
test('a press opens the list and a second shuts it, a click picks, and focus opens nothing — 51.193, 51.197', async () => {
    using _select = await mount(PickAFruit({}))
    trigger().dispatchEvent(new FocusEvent('focus'))
    flushSync()
    expect(isOpen()).toBe(false)
    trigger().click()
    flushSync()
    expect(isOpen()).toBe(true)
    trigger().click()
    flushSync()
    expect(isOpen()).toBe(false)
    trigger().click()
    flushSync()
    ;(document.querySelectorAll('[role=option]')[1] as HTMLElement).click()
    flushSync()
    expect([isOpen(), shown()]).toEqual([false, 'Banana'])
})

// THE REVERT: shut nothing on blur in `select`'s trigger, and the list stays open as focus leaves.
test('leaving the field shuts the list and keeps the pick — 51.199', async () => {
    using _select = await mount(PickAFruit({}))
    press('ArrowDown')
    trigger().dispatchEvent(new FocusEvent('blur'))
    flushSync()
    expect([isOpen(), shown()]).toEqual([false, 'none'])
})

// THE REVERT: drop `data-placeholder` from `select`'s trigger, and nothing marks an empty field.
test('the trigger is marked while nothing is picked, and the picked fruit is marked — 51.200', async () => {
    using _select = await mount(PickAFruit({}))
    expect(trigger().hasAttribute('data-placeholder')).toBe(true)
    press('a')
    press('Enter')
    expect(trigger().hasAttribute('data-placeholder')).toBe(false)
    press('ArrowDown')
    press('ArrowDown')
    expect(
        [...document.querySelectorAll('[role=option][data-selected]')].map(
            (option) => option.textContent,
        ),
    ).toEqual(['Apple'])
})

// 51.201 — THE PICK IS A FIELD of the form it is in. THE REVERT: render no hidden input, and the
// form submits no fruit.
test('a form holding the select submits the picked fruit under its name', async () => {
    using _select = await mount(SubmitWithAForm({}))
    const submitted = () =>
        new FormData(document.querySelector('form') as HTMLFormElement).getAll(
            'fruit',
        )
    expect(submitted()).toEqual([''])
    press('b')
    press('Enter')
    expect(submitted()).toEqual(['Banana'])
    ;(document.querySelector('form > button') as HTMLButtonElement).click()
    flushSync()
    expect(document.querySelector('form > p')?.textContent).toBe(
        'Submitted: fruit=Banana',
    )
})

// 51.204 — A PICK ADDS A FRUIT OR TAKES IT OUT, AND THE LIST STAYS OPEN. THE REVERT: shut the list
// on every pick in `select`, and the second Enter finds it shut.
test('picking adds a fruit, picking it again takes it out, and the list stays open', async () => {
    using _several = await mount(PickSeveral({}))
    const picked = () =>
        [...document.querySelectorAll('[role=option][aria-selected=true]')].map(
            (option) => option.textContent,
        )
    expect(shown()).toBe('none')
    press('ArrowDown')
    press(' ')
    press('ArrowDown')
    press('ArrowDown')
    press('Enter')
    expect([isOpen(), shown(), picked()]).toEqual([
        true,
        'Apple, Cherry',
        ['Apple', 'Cherry'],
    ])
    expect(
        document
            .querySelector('[role=listbox]')
            ?.getAttribute('aria-multiselectable'),
    ).toBe('true')
    ;(document.querySelector('[role=option]') as HTMLElement).click()
    flushSync()
    expect([isOpen(), shown()]).toEqual([true, 'Cherry'])
})

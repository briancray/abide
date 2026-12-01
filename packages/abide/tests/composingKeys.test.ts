// 51.8, 51.22, 56.25 — A KEY AN INPUT METHOD IS COMPOSING WITH IS ITS OWN: the Enter accepting a
// candidate reaches the page as a keydown whose `isComposing` is true.

import { expect, test } from 'bun:test'

import { combobox, flushSync, inlineEdit, listbox } from '#shared'

const press = (onkeydown: unknown, key: string, isComposing: boolean) => {
    const input = document.createElement('input')
    input.value = 'にほん'
    const event = new KeyboardEvent('keydown', { key, cancelable: true })
    Object.defineProperty(event, 'isComposing', { value: isComposing })
    Object.defineProperty(event, 'currentTarget', { value: input })
    ;(onkeydown as (event: KeyboardEvent) => void)(event)
    flushSync()
    return event.defaultPrevented
}

// THE REVERT: drop the guard from `listbox`; `picked` is `one` on the composing Enter.
test('listbox acts on no composing key — 51.8', () => {
    const picked: string[] = []
    const list = listbox({
        items: ['one'],
        onpick: (item) => picked.push(item),
    })
    expect(press(list.onkeydown, 'Enter', true)).toBe(false)
    expect(picked).toEqual([])
    expect(press(list.onkeydown, 'Enter', false)).toBe(true)
    expect(picked).toEqual(['one'])
})

// THE REVERT: drop the guard from `combobox`; the composing ArrowDown opens its list, and is prevented.
test('combobox acts on no composing key — 51.22', () => {
    const box = combobox({ items: ['one'] })
    expect(press(box.input.onkeydown, 'ArrowDown', true)).toBe(false)
    expect(press(box.input.onkeydown, 'ArrowDown', false)).toBe(true)
})

// THE REVERT: drop the guard from `inlineEdit`; the composing Enter saves the edit, `saved 1`.
test('inlineEdit acts on no composing key — 56.25', () => {
    const saved: string[] = []
    const name = inlineEdit({ save: (text) => saved.push(text) })
    name.editing.set(true)
    press(name.input.onkeydown, 'Enter', true)
    press(name.input.onkeydown, 'Escape', true)
    expect(`saved ${saved.length}, ${name.editing.peek()}`).toBe(
        'saved 0, true',
    )
    press(name.input.onkeydown, 'Enter', false)
    expect(saved).toEqual(['にほん'])
})

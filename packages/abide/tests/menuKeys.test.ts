import { afterEach, expect, test } from 'bun:test'

import { menu } from '#shared/menu.ts'

afterEach(() => {
    document.body.replaceChildren()
})

// THE REVERT: step back by `(at - 1 + length) % length`, as the menu once did — from no focused item
// (`at` -1) that lands on the item before the last, and this reports `b`.
test('ArrowUp with no item focused moves focus to the last item — 50.30', () => {
    const parts = menu()
    const list = document.createElement('div')
    list.id = parts.menu.id as string
    for (const text of ['a', 'b', 'c']) {
        const item = document.createElement('button')
        item.setAttribute('role', 'menuitem')
        item.textContent = text
        list.append(item)
    }
    document.body.append(list)
    ;(document.activeElement as HTMLElement | null)?.blur()
    ;(parts.menu.onkeydown as (event: KeyboardEvent) => void)(
        new KeyboardEvent('keydown', { key: 'ArrowUp' }),
    )
    expect(document.activeElement?.textContent).toBe('c')
})

// THE REVERT: drop `:not([disabled]):not([aria-disabled=true])` from the items the keys walk, and
// ArrowDown from `Item 1` steps to the disabled `Item 2`, which takes no
// focus, and focus stays on `Item 1`.
test('the arrows pass over a disabled item and one marked aria-disabled — 50.29', () => {
    const parts = menu()
    const list = document.createElement('div')
    list.id = parts.menu.id as string
    for (const text of ['Item 1', 'Item 2', 'Item 3', 'Item 4']) {
        const item = document.createElement('button')
        item.setAttribute('role', 'menuitem')
        item.textContent = text
        list.append(item)
    }
    ;(list.children[1] as HTMLButtonElement).disabled = true
    list.children[2]!.setAttribute('aria-disabled', 'true')
    document.body.append(list)
    ;(list.firstElementChild as HTMLElement).focus()
    const keydown = parts.menu.onkeydown as (event: KeyboardEvent) => void
    keydown(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(document.activeElement?.textContent).toBe('Item 4')
    keydown(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    expect(document.activeElement?.textContent).toBe('Item 1')
})

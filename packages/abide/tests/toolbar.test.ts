// 51.185-51.189 — `toolbar`'s parts, spread by hand as 32.11 spreads them: an attribute per string, a
// listener per `on<event>`, and the element handed to `bind:element`.

import { afterEach, expect, test } from 'bun:test'

import { flushSync, menu, toolbar } from '#shared'

import { bindPart } from './bindPart.ts'

const bound: (() => void)[] = []
afterEach(() => {
    for (const release of bound.splice(0)) release()
    document.body.replaceChildren()
})

function spread(
    element: HTMLElement,
    ...parts: Record<string, unknown>[]
): HTMLElement {
    for (const part of parts)
        for (const name of Object.keys(part)) {
            const value = part[name]
            if (name === 'bind:element') bound.push(bindPart(part, element))
            else if (name.startsWith('on'))
                element.addEventListener(name.slice(2), value as EventListener)
            else if (typeof value === 'string')
                element.setAttribute(name, value)
        }
    return element
}

function key(target: HTMLElement, name: string): void {
    target.dispatchEvent(
        new KeyboardEvent('keydown', {
            key: name,
            bubbles: true,
            cancelable: true,
        }),
    )
    flushSync()
}

// Buttons in a toolbar, named by their text, with `disabled` on the ones listed.
async function standing(
    labels: string[],
    disabled: string[] = [],
    orientation: 'horizontal' | 'vertical' = 'horizontal',
) {
    const tools = toolbar({ label: 'Actions', orientation })
    const bar = spread(document.createElement('div'), tools.toolbar)
    document.body.append(bar)
    const buttons = labels.map((label) => {
        const button = document.createElement('button')
        button.textContent = label
        button.disabled = disabled.includes(label)
        bar.append(button)
        return button
    })
    for (const button of buttons) spread(button, tools.item)
    // Items settle the tab stop a microtask after they bind.
    await Promise.resolve()
    return { tools, bar, buttons }
}

// THE REVERT: rove every item, disabled or not, and ArrowRight from `Item 1` lands on `Item 2`.
test('the arrows pass over a disabled item, round the ends — 51.187', async () => {
    const { buttons } = await standing(
        ['Item 1', 'Item 2', 'Item 3'],
        ['Item 2'],
    )
    buttons[0]!.focus()
    key(buttons[0]!, 'ArrowRight')
    expect(document.activeElement?.textContent).toBe('Item 3')
    key(buttons[2]!, 'ArrowRight')
    expect(document.activeElement?.textContent).toBe('Item 1')
    key(buttons[0]!, 'ArrowLeft')
    expect(document.activeElement?.textContent).toBe('Item 3')
})

// THE REVERT: rove on a key the control already took, and ArrowDown on the trigger of a vertical
// toolbar also moves the tab stop on to `Item 2`.
test('a menu trigger in a toolbar keeps its ArrowDown — 51.188', async () => {
    const { bar, buttons } = await standing(
        ['Item 1', 'Item 2'],
        [],
        'vertical',
    )
    const actions = menu()
    const trigger = spread(buttons[0]!, actions.trigger)
    const list = document.createElement('div')
    list.innerHTML = '<button role="menuitem">Action 1</button>'
    document.body.append(list)
    spread(list, actions.menu)
    expect(bar.getAttribute('aria-orientation')).toBe('vertical')
    trigger.focus()
    key(trigger, 'ArrowDown')
    expect(actions.open.get()).toBe(true)
    expect(document.activeElement?.textContent).toBe('Action 1')
    expect(trigger.getAttribute('tabindex')).toBe('0')
    expect(buttons[1]!.getAttribute('tabindex')).toBe('-1')
})

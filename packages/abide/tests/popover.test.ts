// 50.19-50.22, 50.48, 50.56, 50.60, 50.76 — `popover`'s parts, spread by hand, and the layer `menu` builds
// on.

import { afterEach, expect, test } from 'bun:test'

import { flushSync, popover, reactive } from '#shared'
import { popoverLayer, type PopoverOptions } from '#shared/popover.ts'

import { bindPart } from './bindPart.ts'

const bound: (() => void)[] = []
afterEach(() => {
    for (const release of bound.splice(0)) release()
    document.body.replaceChildren()
})

// Every part in `parts` spread on `element`, as a template spreads it.
function spread(
    element: HTMLElement,
    part: Record<string, unknown>,
): HTMLElement {
    for (const name of Object.keys(part)) {
        const value = part[name]
        if (name === 'bind:element') bound.push(bindPart(part, element))
        else if (name.startsWith('on'))
            element.addEventListener(name.slice(2), value as EventListener)
        else if (typeof value === 'string') element.setAttribute(name, value)
    }
    return element
}

// A popover on a trigger, holding `Item 1` and `Item 2`, with a button outside both.
function standing(options: PopoverOptions = {}) {
    const parts = popover(options)
    const trigger = document.createElement('button')
    trigger.textContent = 'Panel'
    const panel = document.createElement('div')
    panel.innerHTML = '<button>Item 1</button><button>Item 2</button>'
    const elsewhere = document.createElement('button')
    elsewhere.textContent = 'Elsewhere'
    document.body.append(trigger, panel, elsewhere)
    spread(trigger, parts.trigger)
    spread(panel, parts.popover)
    const item = panel.firstElementChild as HTMLButtonElement
    const isOpen = () => panel.matches(':popover-open')
    // A pointer's click carries `detail` 1; one from a key carries 0.
    const click = () => {
        trigger.dispatchEvent(new MouseEvent('click', { detail: 1 }))
        flushSync()
    }
    return { parts, trigger, panel, item, elsewhere, isOpen, click }
}

const press = (target: Element) =>
    target.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, cancelable: true }),
    )

// THE REVERT: set `openedBy` before the write and leave it there, and the show whose `open` was
// refused reads as opened by a hover — `openedBy` reads 'hover' on a popover still shut.
test('a show whose open is refused leaves how it was opened as it stood — 49.19', () => {
    const open = reactive<boolean>(false, {
        schema: {
            '~standard': {
                version: 1,
                vendor: 'test',
                validate: (value: unknown) =>
                    value === true
                        ? { issues: [{ message: 'held shut' }] }
                        : { value: value as boolean },
            },
        },
    })
    const layer = popoverLayer({ open })
    expect(layer.show('hover')).toBe(false)
    expect([open.peek(), layer.openedBy()]).toEqual([false, undefined])
})

// THE REVERT: drop `stop()` from the popover binding's cleanup, and `open` written false by a pick
// leaves the panel shown.
test('a pick writing false to open shuts the popover — 50.48', () => {
    const { parts, item, isOpen, click } = standing()
    item.addEventListener('click', () => parts.open.set(false))
    click()
    expect(isOpen()).toBe(true)
    item.click()
    flushSync()
    expect(isOpen()).toBe(false)
})

// THE REVERT: have the dismissal write `open` alone, and focus stays on the hidden `Item 1` where the
// trigger is due.
test('Escape or a press outside from focus inside the popover focuses its trigger — 50.60', async () => {
    const { trigger, item, elsewhere, isOpen, click } = standing()
    click()
    item.focus()
    item.dispatchEvent(
        new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
        }),
    )
    flushSync()
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(trigger)

    click()
    item.focus()
    press(document.body)
    flushSync()
    await Bun.sleep(1)
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(trigger)

    // A press that moved focus elsewhere keeps it there.
    click()
    item.focus()
    press(elsewhere)
    elsewhere.focus()
    flushSync()
    await Bun.sleep(1)
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(elsewhere)
})

// THE REVERT: close a popover focus opened on any `focusout`, and Tab from the trigger onto `Item 1`
// closes the popover it is in.
test('a popover focus opened stays while focus moves into it — 50.76', () => {
    const { trigger, item, elsewhere, isOpen } = standing({
        openOnFocus: true,
    })
    trigger.focus()
    flushSync()
    expect(isOpen()).toBe(true)
    item.focus()
    flushSync()
    expect(isOpen()).toBe(true)
    elsewhere.focus()
    flushSync()
    expect(isOpen()).toBe(false)
})

// THE REVERT: close on a leave however the popover opened, and the one focus opened closes as the
// pointer leaves its trigger.
test('a leave closes only a popover a pointer opened — 50.56', () => {
    const { trigger, isOpen, click } = standing({
        openOnFocus: true,
        closeOnLeave: 0,
    })
    const leave = () => {
        trigger.dispatchEvent(
            new PointerEvent('pointerleave', { pointerType: 'mouse' }),
        )
        flushSync()
    }
    trigger.focus()
    flushSync()
    expect(isOpen()).toBe(true)
    leave()
    expect(isOpen()).toBe(true)
    trigger.blur()
    flushSync()
    expect(isOpen()).toBe(false)

    click()
    expect(isOpen()).toBe(true)
    leave()
    expect(isOpen()).toBe(false)
})

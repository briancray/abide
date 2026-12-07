import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import PickOne from './PickOne.abide'
import PickSeveral from './PickSeveral.abide'

const button = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('button')].find(
        (each) => each.textContent === label,
    ) as HTMLButtonElement
const value = () => document.querySelector('p')?.textContent
const press = (key: string) => {
    document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
    flushSync()
}

// THE REVERT: drop `multiple: true`, and pressing Italic lets go of Bold — Value reads Italic alone.
test('each item is pressed on its own, and the value keeps every item pressed', async () => {
    using _styles = await mount(PickSeveral({}))
    expect(value()).toBe('Value: none')
    button('Bold').click()
    flushSync()
    expect(button('Bold').getAttribute('aria-pressed')).toBe('true')
    expect(value()).toBe('Value: Bold')
    button('Italic').click()
    flushSync()
    expect(value()).toBe('Value: Bold, Italic')
    // Every item is its own stop in the tab order.
    expect(button('Italic').hasAttribute('tabindex')).toBe(false)
    button('Bold').click()
    flushSync()
    expect(button('Bold').getAttribute('aria-pressed')).toBe('false')
    expect(value()).toBe('Value: Italic')
})

// THE REVERT: spread no `views.group`, and ArrowRight leaves focus and Value on List.
test('the arrow keys move the value and focus together', async () => {
    using _view = await mount(PickOne({}))
    const radios = () => [
        ...document.querySelectorAll<HTMLElement>('[role=radio]'),
    ]
    expect(radios().map((radio) => radio.getAttribute('tabindex'))).toEqual([
        '0',
        '-1',
    ])
    radios()[0]?.focus()
    press('ArrowRight')
    expect(document.activeElement?.textContent).toBe('Board')
    expect(radios()[1]?.getAttribute('aria-checked')).toBe('true')
    expect(value()).toBe('Value: Board')
    press('ArrowRight')
    expect(document.activeElement?.textContent).toBe('List')
    expect(value()).toBe('Value: List')
})

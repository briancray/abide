import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import KeepToARange from './KeepToARange.abide'
import StepANumber from './StepANumber.abide'
import StepByFive from './StepByFive.abide'

const field = () =>
    document.querySelector('[role=spinbutton]') as HTMLInputElement
const readout = () => document.querySelector('p')?.textContent
const button = (part: 'increment' | 'decrement') =>
    document.querySelector(`[data-spinbutton-${part}]`) as HTMLButtonElement
const key = (name: string) => {
    field().dispatchEvent(
        new KeyboardEvent('keydown', { key: name, cancelable: true }),
    )
    flushSync()
}

// THE REVERT: drop the field's keydown map and ArrowUp leaves Value at 0.
test('the number steps with the keys and the buttons, kept to its range', async () => {
    {
        using _number = await mount(StepANumber({}))
        key('ArrowUp')
        expect(readout()).toBe('Value: 1')
        key('PageUp')
        expect(field().getAttribute('aria-valuenow')).toBe('11')
        button('decrement').click()
        flushSync()
        expect(readout()).toBe('Value: 10')
    }
    {
        using _number = await mount(StepByFive({}))
        field().value = '13'
        field().dispatchEvent(new Event('change'))
        flushSync()
        expect(field().value).toBe('15')
    }
    {
        using _number = await mount(KeepToARange({}))
        expect(button('decrement').disabled).toBe(true)
        key('End')
        expect([field().value, button('increment').disabled]).toEqual([
            '3',
            true,
        ])
    }
})

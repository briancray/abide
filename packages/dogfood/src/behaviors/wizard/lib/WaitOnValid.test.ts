import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import GoBackToAStep from './GoBackToAStep.abide'
import WaitOnValid from './WaitOnValid.abide'

const next = () =>
    document.querySelector('[data-wizard-next]') as HTMLButtonElement
const onStep = () => document.querySelector('p')?.textContent

// THE REVERT: drop `valid` and Next stands enabled over an empty name — `disabled` reads false.
test('the wizard goes on once a step is done', async () => {
    using _wait = await mount(WaitOnValid({}))
    expect([onStep(), next().disabled]).toEqual(['On step: 1', true])
    const name = document.querySelector('input') as HTMLInputElement
    name.value = 'Text 1'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    expect(next().disabled).toBe(false)
    next().click()
    flushSync()
    expect(onStep()).toBe('On step: 2')
})

// THE REVERT: drop `{...setup.step(step)}` and no step is marked done or pressable — 0 `[data-done]`.
test('the wizard goes back to any step done', async () => {
    using _back = await mount(GoBackToAStep({}))
    next().click()
    flushSync()
    next().click()
    flushSync()
    expect(document.querySelector('[aria-current=step]')?.textContent).toBe(
        'Step 3',
    )
    expect(document.querySelectorAll('[data-done]')).toHaveLength(2)
    ;(document.querySelector('[data-done]') as HTMLElement).click()
    flushSync()
    expect(onStep()).toBe('On step: 1')
})

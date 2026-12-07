import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import LoopSlides from './LoopSlides.abide'
import StepSlides from './StepSlides.abide'

const current = () => document.querySelector('[data-current]')?.textContent
const button = (name: string) =>
    [...document.querySelectorAll('button')].find(
        (each) => each.textContent === name,
    ) as HTMLButtonElement
function click(name: string) {
    button(name).click()
    flushSync()
}

// 53.67, 53.69 — THE BUTTONS STEP FROM THE CURRENT SLIDE, each disabled at its end. THE REVERT: step from
// `selected` rather than `current`, and the second Next lands where the first did.
test('next and previous step from the slide current, each disabled at its end', async () => {
    using _slides = await mount(StepSlides({}))
    expect(button('Previous').disabled).toBe(true)
    click('Next')
    click('Next')
    expect(current()).toBe('Meadow')
    click('Next')
    expect(current()).toBe('Glacier')
    expect(button('Next').disabled).toBe(true)
    click('Previous')
    expect(current()).toBe('Meadow')
})

// 53.67 — A LOOPING CAROUSEL GOES ROUND. THE REVERT: drop `loop`, and Previous on the first slide is
// disabled and leaves it there.
test('previous goes from the first slide to the last, and next back', async () => {
    using _slides = await mount(LoopSlides({}))
    expect(button('Previous').disabled).toBe(false)
    click('Previous')
    expect(current()).toBe('Glacier')
    click('Next')
    expect(current()).toBe('Harbor')
})

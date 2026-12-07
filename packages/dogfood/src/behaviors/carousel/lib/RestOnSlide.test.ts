import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import RestOnSlide from './RestOnSlide.abide'

const slide = (name: string) =>
    [...document.querySelectorAll('li')].find(
        (each) => each.textContent === name,
    ) as HTMLElement
const current = () => document.querySelector('[data-current]')?.textContent

// 53.61, 53.69, 53.70 — THE CAROUSEL RESTS ON THE SLIDE `selected` NAMES, the row named a carousel and
// each item a slide. THE REVERT: rest on the first item whatever `selected` names, and pressing
// `rest = 'Meadow'` leaves Harbor current.
test('the row is a carousel of slides, resting on the one selected', async () => {
    using _slides = await mount(RestOnSlide({}))
    const host = document.querySelector('ul') as HTMLElement
    expect(host.getAttribute('aria-roledescription')).toBe('carousel')
    expect(host.getAttribute('role')).toBe('region')
    expect(slide('Canyon').getAttribute('aria-roledescription')).toBe('slide')
    expect(current()).toBe('Harbor')
    expect(slide('Harbor').hasAttribute('data-selected')).toBe(true)
})

// 53.61, 53.63 — A NEW SELECTED SLIDE IS WHERE THE CAROUSEL RESTS. THE REVERT: hold `current` apart from
// the resting item, and pressing `rest = 'Meadow'` leaves Harbor current.
test('choosing a slide rests the carousel on it', async () => {
    using _slides = await mount(RestOnSlide({}))
    ;(document.querySelector('button') as HTMLButtonElement).click()
    flushSync()
    expect(current()).toBe('Meadow')
    expect(slide('Meadow').hasAttribute('data-selected')).toBe(true)
    expect(slide('Harbor').hasAttribute('data-selected')).toBe(false)
})

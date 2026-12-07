import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import PlaySlides from './PlaySlides.abide'

const play = () =>
    document.querySelector('[data-carousel-play]') as HTMLButtonElement
const current = () => document.querySelector('[data-current]')?.textContent

// 53.75, 53.77 — THE ROW ARRIVES PLAYING, AND ITS BUTTON PAUSES IT. THE REVERT: drop `autoplay`, and it
// arrives paused.
test('the slides arrive playing, and the button pauses and plays them', async () => {
    using _slides = await mount(PlaySlides({}))
    expect(play().getAttribute('aria-pressed')).toBe('true')
    expect(play().textContent).toBe('Pause')
    play().click()
    flushSync()
    expect(play().getAttribute('aria-pressed')).toBe('false')
    expect(play().textContent).toBe('Play')
    play().click()
    flushSync()
    expect(play().getAttribute('aria-pressed')).toBe('true')
    expect(current()).toBe('Harbor')
})

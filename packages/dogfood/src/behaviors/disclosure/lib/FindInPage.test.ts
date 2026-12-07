import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import FindInPage from './FindInPage.abide'

const button = () => document.querySelector('button') as HTMLButtonElement
const region = () => document.querySelector('p') as HTMLElement

// THE REVERT: write `hidden={!details.open}` after the spread, and the region is plain hidden — find
// in page cannot reach the word, so no `beforematch` ever opens it.
test('a region is hidden until its button shows it, and found by find in page', async () => {
    using _details = await mount(FindInPage({}))
    expect(region().getAttribute('hidden')).toBe('until-found')
    expect(button().getAttribute('aria-controls')).toBe(region().id)
    button().click()
    flushSync()
    expect(region().hasAttribute('hidden')).toBe(false)
    expect(button().getAttribute('aria-expanded')).toBe('true')
    button().click()
    flushSync()
    expect(region().getAttribute('hidden')).toBe('until-found')
    // A find in page reaching the shut region opens it.
    region().dispatchEvent(new Event('beforematch'))
    flushSync()
    expect(region().hasAttribute('hidden')).toBe(false)
    expect(button().getAttribute('aria-expanded')).toBe('true')
})

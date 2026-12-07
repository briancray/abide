import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import FilterCount from './FilterCount.abide'

const region = () =>
    document.querySelector('[data-announce-polite]') as HTMLElement
const readOut = () => region().textContent?.trim()
const spoken = () =>
    [...region().childNodes].find(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
    )

function type(text: string) {
    const input = document.querySelector('input') as HTMLInputElement
    input.value = text
    input.dispatchEvent(new Event('input'))
    flushSync()
}

// THE REVERT: drop the `announce` from `filter`, and the region stays empty as the list narrows.
test('a filter reads out how many match, each message in place of the last — 50.49, 50.51', async () => {
    using _filter = await mount(FilterCount({}))
    expect(region().getAttribute('aria-live')).toBe('polite')
    expect(readOut()).toBe('')
    type('a')
    expect(readOut()).toBe('2 of 3 match')
    type('an')
    expect(readOut()).toBe('1 of 3 match')
})

// THE REVERT: key the message by its text rather than its `count`, and the second "1 of 3 match"
// reuses the node the first one made — a screen reader hears nothing new.
test('the same words said twice land twice, each replacing the last — 50.52', async () => {
    using _filter = await mount(FilterCount({}))
    type('b')
    const first = spoken()
    expect(readOut()).toBe('1 of 3 match')
    type('ba')
    expect(readOut()).toBe('1 of 3 match')
    expect(spoken()).not.toBe(first)
})

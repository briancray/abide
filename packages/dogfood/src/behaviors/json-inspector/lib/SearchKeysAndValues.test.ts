import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import SearchKeysAndValues from './SearchKeysAndValues.abide'

// A row's pointer, read back from the id the parts write on its item.
const pointerOf = (item: Element) =>
    decodeURIComponent(item.id.replace(/^json-\d+-/, ''))
const items = () => [...document.querySelectorAll('[role=treeitem]')]
const shown = () => items().map(pointerOf)
const at = (pointer: string) =>
    items().find((item) => pointerOf(item) === pointer) as HTMLElement
const found = () => document.querySelector('.status')?.textContent?.trim()
function search(text: string) {
    const input = document.querySelector(
        '[data-json-inspector-search]',
    ) as HTMLInputElement
    input.value = text
    input.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
}
function press(key: string) {
    ;(document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true }),
    )
    flushSync()
}

const ROOT_OPEN = ['', '/name', '/count', '/done', '/note', '/tags', '/section']

// 51.160, 51.161, 51.162 — A SEARCH SHOWS WHAT MATCHES AND WHAT HOLDS IT, opened, each match marked,
// and clearing it gives back the tree as it was. THE REVERT: mark every row that shows, and
// `/section` carries `data-match`.
test('a search shows its matches and what holds them, opened and marked', async () => {
    using _json = await mount(SearchKeysAndValues({}))
    search('loaded')
    expect(shown()).toEqual(['', '/section', '/section/status'])
    expect(found()).toBe('Found: 1')
    expect(at('/section/status').hasAttribute('data-match')).toBe(true)
    expect(at('/section').hasAttribute('data-match')).toBe(false)
    expect(at('/section/status').querySelector('mark')?.textContent).toBe(
        'loaded',
    )
    search('')
    expect(shown()).toEqual(ROOT_OPEN)
})

// 51.161 — A ROW SHUT DURING A SEARCH STAYS SHUT UNTIL THE SEARCH CHANGES, and what it shut is not
// written to `expanded`. THE REVERTS: read the rows holding a match as open whatever was toggled, and
// Left on `/section` leaves its rows showing; write the toggle to `expanded`, and the tree differs
// once the search is cleared.
test('a row shut during a search stays shut until the search changes', async () => {
    using _json = await mount(SearchKeysAndValues({}))
    search('loaded')
    at('/section').focus()
    press('ArrowLeft')
    expect(shown()).toEqual(['', '/section'])
    search('loade')
    expect(shown()).toEqual(['', '/section', '/section/status'])
    search('')
    expect(shown()).toEqual(ROOT_OPEN)
})

// 51.160 — A KEY OR A VALUE THAT MATCHES KEEPS ALL IT HOLDS, shut until opened. THE REVERT: keep only
// the entries that match under a match, and `/tags` shows as a leaf.
test('a matching row keeps everything it holds', async () => {
    using _json = await mount(SearchKeysAndValues({}))
    search('tags')
    expect(shown()).toEqual(['', '/tags'])
    expect(at('/tags').getAttribute('aria-expanded')).toBe('false')
    at('/tags').focus()
    press('ArrowRight')
    expect(shown()).toEqual(['', '/tags', '/tags/0', '/tags/1'])
})

import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import PageWindow from './PageWindow.abide'

const listed = () =>
    [...document.querySelectorAll('nav > *')].map((each) =>
        each.textContent?.trim(),
    )
const press = (label: string) => {
    for (const button of document.querySelectorAll('nav button'))
        if (button.textContent?.trim() === label)
            (button as HTMLButtonElement).click()
    flushSync()
}

// 51.126, 51.127 — `link` of any page writes `page`, so a window of pages written by hand works
// without `items`.
// THE REVERT: walk `list.items` instead of the window, and the first and last pages and a gap come back.
test('a window of five pages slides with the page showing, no first, last or gap — 51.126, 51.127', async () => {
    using _pages = await mount(PageWindow({}))
    expect(listed()).toEqual(['‹', '1', '2', '3', '4', '5', '›'])
    press('4')
    expect(listed()).toEqual(['‹', '2', '3', '4', '5', '6', '›'])
    expect(
        document.querySelector('[aria-current=page]')?.textContent?.trim(),
    ).toBe('4')
    press('›')
    press('›')
    press('›')
    press('›')
    expect(listed()).toEqual(['‹', '4', '5', '6', '7', '8', '›'])
    expect(
        document.querySelector('[aria-current=page]')?.textContent?.trim(),
    ).toBe('8')
})

import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import PageButtons from './PageButtons.abide'

const listed = () =>
    [...document.querySelectorAll('nav > *')].map((each) =>
        each.textContent?.trim(),
    )
const page = () => document.querySelector('p')?.textContent
const press = (label: string) => {
    for (const button of document.querySelectorAll('nav button'))
        if (button.textContent?.trim() === label)
            (button as HTMLButtonElement).click()
    flushSync()
}

// 51.125-51.128 — THE PAGES LISTED HOLD ONE LENGTH, THE FAR ONES FOLDED INTO A GAP, AND NEXT DOES
// NOTHING ON THE LAST PAGE. THE REVERT: list every page rather than `list.items`, and 12 pages
// show where 7 and a gap are.
test('the list turns a page at a time, the far pages folded — 51.125, 51.126, 51.127, 51.128', async () => {
    using _pages = await mount(PageButtons({}))
    expect(page()).toBe('Page: 1')
    expect(listed()).toEqual([
        'Previous',
        '1',
        '2',
        '3',
        '4',
        '5',
        '…',
        '12',
        'Next',
    ])
    press('12')
    expect(page()).toBe('Page: 12')
    expect(
        document.querySelector('[aria-current=page]')?.textContent?.trim(),
    ).toBe('12')
    press('Next')
    expect(page()).toBe('Page: 12')
    press('Previous')
    expect(page()).toBe('Page: 11')
    expect(listed()).toEqual([
        'Previous',
        '1',
        '…',
        '8',
        '9',
        '10',
        '11',
        '12',
        'Next',
    ])
})

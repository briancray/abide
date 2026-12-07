import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import FoldTheMiddle from './FoldTheMiddle.abide'

// THE REVERT: drop `max: 3`, and the trail shows all five crumbs with no … to press.
test('a long trail folds its middle into a menu', async () => {
    using _crumbs = await mount(FoldTheMiddle({}))
    const shown = [...document.querySelectorAll('nav > *')].map(
        (each) => each.textContent,
    )
    expect(shown).toEqual(['Home', '…', 'Fruit', 'Apple'])
    expect(document.querySelector('[aria-current=page]')?.textContent).toBe(
        'Apple',
    )
    ;(
        document.querySelector('[aria-haspopup=menu]') as HTMLButtonElement
    ).click()
    flushSync()
    const folded = document.querySelector('[role=menu]') as HTMLElement
    expect(folded.matches(':popover-open')).toBe(true)
    expect(
        [...folded.querySelectorAll('a')].map((each) => each.textContent),
    ).toEqual(['Shop', 'Food'])
    expect(document.activeElement?.textContent).toBe('Shop')
    expect(document.activeElement?.getAttribute('href')).toBe('#Shop')
})

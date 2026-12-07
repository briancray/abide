import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount } from '@abide/harness/abide'
import { atMost } from '@abide/harness/gate'

import GroupFlyouts from './GroupFlyouts.abide'

const input = () => document.querySelector('input') as HTMLInputElement
const active = () =>
    document.getElementById(input().getAttribute('aria-activedescendant')!)
        ?.textContent
const activeGroup = () =>
    [...document.querySelectorAll('[role=group][data-active]')].map(
        (group) =>
            group.querySelector('[data-combobox-group-heading]')?.textContent,
    )

function press(key: string) {
    input().dispatchEvent(
        new KeyboardEvent('keydown', { key, cancelable: true }),
    )
    flushSync()
}

async function opened() {
    const picker = await mount(GroupFlyouts({}))
    input().click()
    flushSync()
    return picker
}

// 51.215 — THE GROUP HOLDING THE ACTIVE OPTION CARRIES `data-active`, and a step inside one group
// wakes no group's binding. THE REVERT: read the active key in each group's getter — every step wakes
// all three groups' `data-active`, 6 wakes against 3.
test('the group holding the active option carries data-active, and a step inside it wakes no group — 51.215', async () => {
    using _picker = await opened()
    expect(activeGroup()).toEqual(['Fruit'])
    const work = measure(() => press('ArrowDown'))
    expect(activeGroup()).toEqual(['Fruit'])
    atMost(work, { wakes: 3 })
    press('ArrowDown')
    expect(activeGroup()).toEqual(['Vegetable'])
})

// 51.216 — A POINTER ON A GROUP'S HEADING makes its first option active, which is what a flyout opens
// on. THE REVERT: drop the heading part's `onpointermove` — Apple stays active.
test('a pointer on a group heading makes its first option active — 51.216', async () => {
    using _picker = await opened()
    const heading = [
        ...document.querySelectorAll<HTMLElement>(
            '[data-combobox-group-heading]',
        ),
    ].find((each) => each.textContent === 'Grain')!
    heading.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }))
    flushSync()
    expect([active(), activeGroup()]).toEqual(['Rice', ['Grain']])
})

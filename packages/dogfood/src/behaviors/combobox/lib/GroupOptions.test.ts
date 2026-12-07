import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import GroupOptions from './GroupOptions.abide'

const input = () => document.querySelector('input') as HTMLInputElement
const groups = () =>
    [...document.querySelectorAll('[role=group]')].map((group) => ({
        name: document.getElementById(group.getAttribute('aria-labelledby')!)
            ?.textContent,
        options: [...group.querySelectorAll('[role=option]')].map(
            (option) => option.textContent,
        ),
    }))
const active = () =>
    document.getElementById(input().getAttribute('aria-activedescendant')!)
        ?.textContent

function press(key: string) {
    input().dispatchEvent(
        new KeyboardEvent('keydown', { key, cancelable: true }),
    )
    flushSync()
}

async function opened() {
    const picker = await mount(GroupOptions({}))
    input().click()
    flushSync()
    return picker
}

// 51.214 — EACH GROUP IS NAMED BY ITS HEADING, and the arrows walk the options in the order they are
// drawn. THE REVERT: drop `aria-labelledby` from the group part — no group is named.
test('the options are listed under their groups, and the arrows walk them in that order — 51.214', async () => {
    using _picker = await opened()
    expect(groups().map((group) => group.name)).toEqual([
        'Fruit',
        'Vegetable',
        'Grain',
    ])
    const walked: (string | null | undefined)[] = [active()]
    for (let step = 0; step < 3; step++) {
        press('ArrowDown')
        walked.push(active())
    }
    expect(walked).toEqual(groups().flatMap((group) => group.options))
})

// 51.211, 51.212 — ITEMS OF ONE GROUP ARE GATHERED wherever they come, the groups in the order their
// first items do: Banana comes after Carrot and is still listed under Fruit. THE REVERT: list what was
// found as it came — Banana under a second Fruit, and the arrows leave Fruit and come back to it.
test('items of one group are gathered under it, in the order its first item comes — 51.211, 51.212', async () => {
    using _picker = await opened()
    expect(groups()).toEqual([
        { name: 'Fruit', options: ['Apple', 'Banana'] },
        { name: 'Vegetable', options: ['Carrot'] },
        { name: 'Grain', options: ['Rice'] },
    ])
    press('ArrowDown')
    expect(active()).toBe('Banana')
})

// 51.217, 51.218 — PageDown and PageUp step a group at a time, and stop at either end. THE REVERT:
// hand them to the list — the active option stays where it stood.
test('PageDown and PageUp step a group at a time — 51.217, 51.218', async () => {
    using _picker = await opened()
    const walked: (string | null | undefined)[] = []
    for (const key of [
        'PageDown',
        'PageDown',
        'PageDown',
        'PageUp',
        'ArrowUp',
        'PageUp',
    ]) {
        press(key)
        walked.push(active())
    }
    expect(walked).toEqual([
        'Carrot',
        'Rice',
        'Rice',
        'Carrot',
        'Banana',
        'Banana',
    ])
    press('Enter')
    expect(input().value).toBe('Banana')
})

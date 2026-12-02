import { expect, test } from 'bun:test'

import { combobox, flushSync } from '@abide/abide'
import { measure, mount, settled } from '@abide/harness/abide'
import { atMost } from '@abide/harness/gate'

import DealsByStage from './DealsByStage.abide'

const input = () => document.querySelector('input') as HTMLInputElement
const stages = () =>
    [...document.querySelectorAll('[role=group]')].map((group) => ({
        stage: document.getElementById(group.getAttribute('aria-labelledby')!)
            ?.textContent,
        deals: [...group.querySelectorAll('[role=option]')].map(
            (option) => option.textContent,
        ),
    }))
const active = () =>
    document.getElementById(input().getAttribute('aria-activedescendant')!)
        ?.textContent
const activeStage = () =>
    [...document.querySelectorAll('[role=group][data-active]')].map(
        (group) =>
            group.querySelector('[data-combobox-group-heading]')?.textContent,
    )

function type(text: string) {
    input().value = text
    input().dispatchEvent(new Event('input'))
    flushSync()
}

function press(key: string) {
    input().dispatchEvent(
        new KeyboardEvent('keydown', { key, cancelable: true }),
    )
    flushSync()
}

async function opened() {
    const picker = await mount(DealsByStage({}))
    await settled()
    input().click()
    flushSync()
    return picker
}

// 51.211, 51.212, 51.214 — THE DEALS ARE LISTED UNDER THEIR STAGES, each stage a group its heading
// names, and the arrows walk them in the order they are drawn.
test('the deals are listed under their stages, and the arrows walk them in that order', async () => {
    using _picker = await opened()
    expect(stages()).toEqual([
        {
            stage: 'lead',
            deals: [
                'Hopper & Co pilot',
                expect.any(String),
                expect.any(String),
            ],
        },
        { stage: 'qualified', deals: ['Langley Research seats'] },
        {
            stage: 'proposal',
            deals: ['Analytical Engines renewal', expect.any(String)],
        },
        { stage: 'won', deals: [expect.any(String)] },
    ])
    const walked: (string | null | undefined)[] = [active()]
    for (let step = 0; step < 6; step++) {
        press('ArrowDown')
        walked.push(active())
    }
    expect(walked).toEqual(stages().flatMap((stage) => stage.deals))
})

test('typing keeps only the stages holding a deal it matches', async () => {
    using _picker = await opened()
    type('seats')
    expect(stages()).toEqual([
        { stage: 'qualified', deals: ['Langley Research seats'] },
    ])
})

// 51.215 — THE STAGE HOLDING THE ACTIVE DEAL CARRIES `data-active`, and a step inside one stage wakes
// no stage's binding. THE REVERT: read the active key in each group's getter — every step wakes all
// four groups' `data-active`, 7 wakes against 3.
test('the stage holding the active deal carries data-active, and a step inside it wakes no stage', async () => {
    using _picker = await opened()
    expect(activeStage()).toEqual(['lead'])
    const work = measure(() => press('ArrowDown'))
    expect(activeStage()).toEqual(['lead'])
    atMost(work, { wakes: 3 })
    press('ArrowDown')
    press('ArrowDown')
    expect(activeStage()).toEqual(['qualified'])
})

// 51.216 — A POINTER ON A STAGE'S HEADING makes its first deal active, which is what a flyout opens on.
test('a pointer on a stage heading makes its first deal active', async () => {
    using _picker = await opened()
    const heading = [
        ...document.querySelectorAll<HTMLElement>(
            '[data-combobox-group-heading]',
        ),
    ].find((each) => each.textContent === 'proposal')!
    heading.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }))
    flushSync()
    expect([active(), activeStage()]).toEqual([
        'Analytical Engines renewal',
        ['proposal'],
    ])
})

// 51.217, 51.218 — PageDown and PageUp step a stage at a time, and stop at either end. THE REVERT:
// hand them to the list — the active deal stays where it stood.
test('PageDown and PageUp step a stage at a time', async () => {
    using _picker = await opened()
    const walked: (string | null | undefined)[] = []
    for (const key of [
        'PageDown',
        'PageDown',
        'PageDown',
        'PageDown',
        'PageUp',
        'ArrowDown',
        'PageUp',
    ]) {
        press(key)
        walked.push(active())
    }
    expect(walked).toEqual([
        'Langley Research seats',
        'Analytical Engines renewal',
        stages()[3]!.deals[0],
        stages()[3]!.deals[0],
        'Analytical Engines renewal',
        stages()[2]!.deals[1],
        'Langley Research seats',
    ])
    press('Enter')
    expect(document.querySelector('strong')?.textContent).toBe(
        'Langley Research seats',
    )
})

// 51.211, 51.212 — ITEMS OF ONE GROUP ARE GATHERED wherever they come, the groups in the order their
// first items do. THE REVERT: list what was found as it came — `items` reads a1, b1, a2, and the arrows
// leave group a and come back to it.
test('items of one group are gathered under it, in the order its first item comes', () => {
    const box = combobox({
        items: ['b1', 'a1', 'b2', 'a2'],
        group: (item) => item[0]!,
    })
    box.open.set(true)
    expect([
        box.groups.map((group) => [group.name, group.items]),
        box.items,
    ]).toEqual([
        [
            ['b', ['b1', 'b2']],
            ['a', ['a1', 'a2']],
        ],
        ['b1', 'b2', 'a1', 'a2'],
    ])
})

test('a combobox given no group lists no groups', () => {
    const box = combobox({ items: ['a', 'b'] })
    box.open.set(true)
    expect(box.groups).toEqual([])
})

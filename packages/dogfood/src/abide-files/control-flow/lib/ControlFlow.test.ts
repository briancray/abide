import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount } from '@abide/harness/abide'

import If from './If.abide'
import Key from './Key.abide'

const field = () => document.querySelector('input')

// 32.12 — `{#if}` RENDERS ONE BRANCH: the field is in the page only while `shown` is true, and No field
// only while it is not. THE REVERT: render both arms — the field stands before the press.
test('the field is in the page only while shown is true — 32.12', async () => {
    using _if = await mount(If({}))
    const press = () => {
        document.querySelector('button')?.click()
        flushSync()
    }
    expect(field()).toBeNull()
    expect(document.querySelector('p')?.textContent).toBe('No field')
    press()
    expect(field()).not.toBeNull()
    expect(document.querySelector('p')).toBeNull()
    press()
    expect(field()).toBeNull()
})

// 32.29 — A KEYED ROW STAYS WITH ITS ITEM: `list.shift()` takes A's row out, builds nothing and
// rewrites no other row, so what was typed beside B stays beside B. THE REVERT: drop `key item` —
// the rows are positional, every label is rewritten, and B's text is beside C.
test('removing an item removes its row and rewrites no other — 32.29', async () => {
    using _key = await mount(Key({}))
    const second = document.querySelector(
        'input[aria-label="B"]',
    ) as HTMLInputElement
    second.value = 'typed'
    const work = measure(() => {
        document.querySelector('button')?.click()
        flushSync()
    })
    expect(
        [...document.querySelectorAll('label')].map((row) =>
            row.textContent?.trim(),
        ),
    ).toEqual(['B', 'C'])
    expect(document.querySelector('input') === second).toBe(true)
    expect(second.value).toBe('typed')
    expect(work.nodesCreated).toBe(0)
    expect(work.dataWrites).toBe(0)
})

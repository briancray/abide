import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount, settled } from '@abide/harness/abide'

import saveCount from '../saveCount.rpc.ts'
import CheckAValue from './CheckAValue.abide'
import CheckWithAFunction from './CheckWithAFunction.abide'

const issues = () =>
    [...document.querySelectorAll('p')].at(-1)?.textContent ?? ''

// 19.25 — WHAT IS WRONG IS KEYED BY WHERE IT IS, and a value that fits has nothing wrong. THE REVERT:
// a schema with no `minLength` — `A` fits, and Issues is none from the start.
test('a value that does not fit names its field, and one that fits has no issues', async () => {
    using _check = await mount(CheckAValue({}))
    expect(Object.keys(JSON.parse(issues().slice('Issues: '.length)))).toEqual([
        'name',
    ])
    const field = document.querySelector('input') as HTMLInputElement
    field.value = 'Ad'
    field.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    expect(issues()).toBe('Issues: none')
})

// 19.4 — WHAT A FUNCTION THROWS IS THE REFUSAL'S `''` ENTRY, and the frame shows the message the
// handler's refusal carries. THE REVERT: return `{ count }` without the throw — Issues stays none.
test('a function that throws refuses the call, and Issues shows what it threw', async () => {
    using _check = await mount(CheckWithAFunction({}))
    let refusal: unknown
    try {
        await saveCount({ count: -1 })
    } catch (thrown) {
        refusal = thrown
    }
    const refused = saveCount.isError(refusal, 'ValidationError')
        ? refusal.data
        : {}
    expect(refused['']?.[0]).toBe('Count must be above 0')
    document.querySelector('button')?.click()
    await settled()
    expect(issues()).toBe(`Issues: ${refused['']?.[0]}`)
})

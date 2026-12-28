import { expect, test } from 'bun:test'

import { reactive } from '#shared'
import type { ItemKey } from '#shared/itemKey.ts'
import type { Reactive } from '#shared/reactive/index.ts'
import { type Picked, Selection } from '#shared/Selection.ts'

type Held = Reactive<Picked<ItemKey, boolean>>

test('put adds and takes out a key of many, and leaves the anchor', () => {
    const many = new Selection(undefined, true)
    many.pick('a')
    many.put('b', true)
    expect(many.selected.get()).toEqual(['a', 'b'])
    many.put('a', false)
    expect(many.selected.get()).toEqual(['b'])
    expect(many.anchor).toBe('a')
})

// THE REVERT: drop the check of what is held; putting out a key that is not in clears the one that
// is, and a key put in again writes a second list.
test('put writes nothing where the key is as asked already', () => {
    const one = new Selection(undefined, false)
    one.put('a', true)
    one.put('b', false)
    expect(one.selected.get()).toBe('a')
    one.put('a', false)
    expect(one.selected.get()).toBeUndefined()

    const held = reactive<readonly ItemKey[]>(['a'])
    const before = held.get()
    new Selection(held as unknown as Held, true).put('a', true)
    expect(held.get()).toBe(before)
})

// A BEHAVIOR'S ANATOMY names where each part was spread: the spreads an example's source writes, each
// with the tag it is written on.

import { expect, test } from 'bun:test'

import { spreadsIn } from './anatomyOf.ts'

// THE REVERT: drop the nested-brace arm of `spreadsIn`'s pattern, and `copy({ value })` is lost.
test('every spread an example writes is read with its tag, an object argument and all', () => {
    expect(
        spreadsIn(`<script>
const item = form(add)
</script>

<form {...item.form}>
    <label>name <input {...item.field('name').input}></label>
    <small {...item.field('name').error}>{item.field('name').message}</small>
    <button {...copy({ value: 'Text 1' })}>Copy</button>
</form>`),
    ).toEqual([
        { tag: 'form', expression: 'item.form' },
        { tag: 'input', expression: "item.field('name').input" },
        { tag: 'small', expression: "item.field('name').error" },
        { tag: 'button', expression: "copy({ value: 'Text 1' })" },
    ])
})

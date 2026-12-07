// A BEHAVIOR'S ANATOMY names where each part was spread: the spreads an example's source writes, each
// with the tag it is written on.

import { expect, test } from 'bun:test'

import { spreadsIn } from './anatomyOf.ts'

// THE REVERT: drop the nested-brace arm of `spreadsIn`'s pattern, and `copy({ value })` is lost.
test('every spread an example writes is read with its tag, an object argument and all', () => {
    expect(
        spreadsIn(`<script>
const deal = form(addDeal)
</script>

<form {...deal.form}>
    <label>name <input {...deal.field('name').input}></label>
    <small {...deal.field('name').error}>{deal.field('name').message}</small>
    <button {...copy({ value: 'hello@example.com' })}>Copy</button>
</form>`),
    ).toEqual([
        { tag: 'form', expression: 'deal.form' },
        { tag: 'input', expression: "deal.field('name').input" },
        { tag: 'small', expression: "deal.field('name').error" },
        { tag: 'button', expression: "copy({ value: 'hello@example.com' })" },
    ])
})

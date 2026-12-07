import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import PerFile from './PerFile.abide'
import PerInstance from './PerInstance.abide'
import Scoped from './Scoped.abide'

const readouts = () =>
    [...document.querySelectorAll('p')].map((line) =>
        line.textContent?.replace(/\s+/g, ' ').trim(),
    )

// 34.1, 34.2 — A `<script>` IS EACH INSTANCE'S OWN, A `<script module>` IS THE FILE'S: a press on the
// first Counter moves its Count alone, and a press on either Total moves both. THE REVERT: move
// `count` into a `<script module>` — the second Count reads 1 as well.
test('each instance keeps its own count, and a module value is shared — 34.1', async () => {
    {
        using _counters = await mount(PerInstance({}))
        document.querySelector('button')?.click()
        flushSync()
        expect(readouts()).toEqual([
            'count += 1 Count: 1',
            'count += 1 Count: 0',
        ])
    }
    using _totals = await mount(PerFile({}))
    const before = readouts()
    ;[...document.querySelectorAll('button')].at(-1)?.click()
    flushSync()
    const total = Number(before[0]?.split('Total: ')[1])
    expect(readouts()).toEqual([
        `total += 1 Total: ${total + 1}`,
        `total += 1 Total: ${total + 1}`,
    ])
})

// The scope token: an attribute every rule in a `<style>` requires.
const tokensOf = (element: Element) =>
    element.getAttributeNames().filter((name) => name !== 'class')

// 34.4 — A `<style>` IS THE COMPONENT'S OWN: Inside carries its scope token, and Outside, a `p` in the
// file using it, carries none. THE REVERT: write the same `<style>` in Scoped.abide too — Outside
// carries a token of its own, where none is due.
test("a component's style reaches its own markup alone — 34.4", async () => {
    using _scoped = await mount(Scoped({}))
    const [outside, inside] = document.querySelectorAll('p')
    if (!outside || !inside) throw new Error('two lines render')
    expect(tokensOf(outside)).toEqual([])
    expect(tokensOf(inside)).toHaveLength(1)
})

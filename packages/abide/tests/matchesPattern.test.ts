// 13.12 — WHAT A PATTERN HOLDS: an object by the members it names, and any other value only itself.

import { expect, test } from 'bun:test'

import { matchesPattern } from '#shared/reactive/matchesPattern.ts'

// THE REVERT: walk every object's keys in `holds`; a `Date` has none, so `another day: true`, and a `Map`
// holds every other.
test('a value with no members to name holds only itself — 13.12', () => {
    const day = new Date(1)
    const map = new Map([['a', 1]])
    const held = { day, map, city: 'Oslo' }
    expect(`another day: ${matchesPattern(held, { day: new Date(2) })}`).toBe(
        'another day: false',
    )
    expect(matchesPattern(held, { day: new Date(1), city: 'Oslo' })).toBe(true)
    expect(matchesPattern(held, { map: new Map() })).toBe(false)
    expect(matchesPattern(held, { map })).toBe(true)
})

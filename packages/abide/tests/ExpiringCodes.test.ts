// 26.30, 44.14 — THE CODES A PERSON CARRIES BETWEEN TWO MACHINES: the bridge's pairing code and a
// device login's two are each held in an `ExpiringCodes`, so what makes one stand, lapse and spend is
// stated once and checked here once.

import { expect, test } from 'bun:test'

import { answerBridge, mintCode } from '#server/bridgeRelay.ts'
import { ExpiringCodes } from '#server/ExpiringCodes.ts'

// THE REVERT: drop the `delete` from `take`; the code reads its entry a second time.
test('a code stands until it is spent, and is spent once', () => {
    const codes = new ExpiringCodes<string>(60_000)
    const { code } = codes.hold('ada')
    expect(codes.get(code)).toBe('ada')
    expect(codes.take(code)).toBe('ada')
    expect(codes.take(code)).toBeUndefined()
    expect(codes.get(code)).toBeUndefined()
})

// THE REVERT: drop the `expires` test from `get`; the lapsed code reads its entry.
test('a lapsed code reads nothing, and is not counted', () => {
    const codes = new ExpiringCodes<string>(0)
    const { code } = codes.hold('ada')
    expect(codes.get(code)).toBeUndefined()
    expect(codes.size).toBe(0)
})

// THE REVERT: drop the `while` from `hold`; the second entry replaces the first under one code.
test('a code drawn twice is drawn again rather than replacing what it holds', () => {
    const drawn = ['same', 'same', 'other']
    const codes = new ExpiringCodes<string>(60_000, () => drawn.shift() ?? '')
    const first = codes.hold('ada').code
    const second = codes.hold('grace').code
    expect([first, second]).toEqual(['same', 'other'])
    expect([codes.get(first), codes.get(second)]).toEqual(['ada', 'grace'])
    expect(codes.size).toBe(2)
})

// 44.14 — THE BRIDGE'S PAIRING CODE IS ONE OF THEM. THE REVERT: read it with `get` rather than `take`
// in `pair`; the second bridge pairs with the same code.
test('a pairing code pairs one bridge, once — 44.14', async () => {
    const { code } = mintCode('once', JSON.stringify(null))
    const pair = async () =>
        (await answerBridge(
            new Request(`http://app.test/__abide/bridge?code=${code}`),
        )) as Response
    const first = await pair()
    expect(first.status).toBe(200)
    await first.body?.cancel()
    const second = await pair()
    expect(second.status).toBe(403)
    await second.body?.cancel()
})

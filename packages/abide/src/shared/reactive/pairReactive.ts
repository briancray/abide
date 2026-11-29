// 32.6 — A `{ get, set }` PAIR AS A `Reactive`, for the places a pair has to be one: a `bind:` on
// a component, whose child's prop cell adopts what it is bound to (11.12) and writes through it
// (11.58), and `route.query`, read off the address and written by navigating (30.41, 30.44). Its value is what `get` answers, recomputed as whatever `get` reads changes; its `set` is
// the pair's, and nothing stands here — the value moves when what `get` reads does, as an element's
// `bind:value={{get, set}}` does.
//
// A PROTOTYPE, NOT A BRANCH in the core's `set`, for `brandedPrototype`'s reason: `seat`
// leaves a seat it does not own alone, and the adoption path reaches this `set` through the
// value it adopted.

import { cellOf } from './cellShape.ts'
import { reactive } from './index.ts'
import { brandedPrototype, type Reactive } from './Reactive.ts'
import { untracked } from './tracking.ts'

type Pair = { get(): unknown; set(value: unknown): void }

const PAIR: unique symbol = Symbol('abide.pair')

const PAIR_PROTOTYPE = brandedPrototype({
    set(this: { [PAIR]: Pair }, value: unknown): undefined {
        this[PAIR].set(value)
        return undefined
    },
    // 5.27 — the core's `patch` mutates the value in place, which the pair never hears; a copy
    // mutated and set is the write the pair is for.
    patch(this: { [PAIR]: Pair }, mutate: (value: unknown) => void): void {
        const pair = this[PAIR]
        const copy = structuredClone(untracked(readPair, pair, undefined))
        mutate(copy)
        pair.set(copy)
    },
})

function readPair(pair: Pair): unknown {
    return pair.get()
}

/**
 * A `Reactive` whose value is what `pair.get` answers and whose `set` writes through `pair.set`,
 * gated by `identity` where one is given (5.1).
 *
 * The prototype is set ON THE CELL'S OWN CALLABLE, which is what an adoption writes through and
 * what a scoped forwarder (`scoped.ts`) forwards to — re-seating the forwarder instead would drop
 * the `[CELL]` getter its prototype carries.
 */
export function pairReactive(
    pair: Pair,
    identity?: (next: unknown, previous: unknown) => unknown,
): Reactive<unknown> {
    const over = reactive(
        () => pair.get(),
        identity === undefined ? undefined : { identity },
    )
    const value = cellOf(over).reactive as unknown as {
        [PAIR]: Pair
    }
    Object.setPrototypeOf(value, PAIR_PROTOTYPE)
    value[PAIR] = pair
    return over as Reactive<unknown>
}

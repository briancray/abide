/**
 * The members the `Reactive` type declares, taken from REGISTRY's `Reactive` section.
 *
 * A constants leaf, with no imports of its own.
 *
 * 31.5 and 31.6 turn on this list: a property access on a name bound to a `Reactive` reaches the
 * VALUE — `regions.join(', ')` is the array's `join` — EXCEPT for a member declared on the
 * `Reactive` itself, which reaches that. Without the list every `n.foo` reads as the API and the
 * value's own members are unreachable, which is what `regions.join is not a function` was.
 *
 * The list names the members every `Reactive` has, which are BOUND when referenced; a member a type
 * built on the `Reactive` adds (a ledger's `append`) is read off the name's type instead and stays as
 * written. The value's TYPE decides either way (`reactiveMembers` in `readsIn`): a value whose own
 * type declares `set` or `error` keeps its own, so a `Map`'s `set` is the map's.
 *
 * WHICH IS WHY A NAME THE `Reactive` DOES NOT DECLARE MUST NOT BE HERE: it takes a member the
 * value really has and resolves it to nothing. This list is exactly `MEMBERS` in
 * `shared/reactive/Reactive.ts`, which already declares `then`, `catch` and `finally` — `value`
 * and `args` are fields of `Cell` and of `CellOptions`, neither of which the `Reactive`
 * exposes.
 */
export const REACTIVE_MEMBERS: ReadonlySet<string> = new Set([
    'get',
    'busy',
    'error',
    'invalidate',
    'isError',
    'issues',
    'patch',
    'peek',
    'ready',
    'refresh',
    'set',
    'synced',
    'stale',
    'watch',
    // A `Reactive` is thenable (1.4), and `catch`/`finally` derive from `then` (1.5).
    'then',
    'catch',
    'finally',
])

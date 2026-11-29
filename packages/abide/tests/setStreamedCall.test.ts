// 16.107, 16.3 — `s.set` GIVEN A STREAMING CALL'S ANSWER ADOPTS THE HANDLER'S VALUE, as it does a
// promise call's: the answer is an async iterable of the chunks with no `then`, so it is told from a
// bare one by the entry it carries — at runtime, and in the type `set` takes.

import { expect, test } from 'bun:test'

import { rpc } from '#server'
import { flushSync, reactive } from '#shared'

const rows = rpc(async function* ({ n }: { n: number }) {
    for (let at = 0; at < n; at += 1) yield `row ${at}`
})

async function streamed(): Promise<void> {
    for (let turn = 0; turn < 6; turn += 1) await Bun.sleep(0)
    flushSync()
}

// THE REVERT: drop the `[CALL_ENTRY]` read from the settled-write arms of `MEMBERS.set` and
// `SIMPLE_PROTOTYPE.set` in `Reactive.ts`; both values store the answer object itself, and `get()`
// is `{ [Symbol.asyncIterator], [CALL_ENTRY] }` where the chunks are owed.
test("set adopts a streaming call's answer, on an unwritten value and a simple one — 16.107", async () => {
    const unwritten = reactive<typeof rows>()
    const simple = reactive<string[]>([])
    unwritten.set(rows({ n: 3 }))
    simple.set(rows({ n: 2 }))
    await streamed()
    expect(unwritten.get()).toEqual(['row 0', 'row 1', 'row 2'])
    expect(simple.get()).toEqual(['row 0', 'row 1'])
})

// THE REVERT: drop the `AsyncIterable & { [CALL_ENTRY] }` arm from `set` in `Reactive.ts`, or make
// `CallAnswer`'s `[CALL_ENTRY]` optional again; either way the two writes above stop compiling under
// `bun run typecheck`. The arm cannot take an optional member instead: one that may be absent is
// one a bare iterable has, and the first `@ts-expect-error` below would go unused.
test('set takes a call answer by its entry, never a bare async iterable — 16.107', () => {
    async function* chunks(): AsyncGenerator<string> {
        yield 'row 0'
    }
    const kept = reactive<string[]>([])
    // @ts-expect-error a bare async iterable carries no entry, and `set` would store it
    kept.set(chunks())
    const counts = reactive<number[]>([])
    // @ts-expect-error the call's value is `string[]`, not this value's `number[]`
    counts.set(rows({ n: 1 }))
    expect(typeof kept.get()).toBe('object')
})

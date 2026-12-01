// 9.6 — A BODY HANDS BACK WHAT IT LIKES ON EACH RUN: a stream, a promise of one, a plain value, a refusal.
// A `refresh` and an `invalidate` take it in as a recompute does, and the stream a run replaces is cancelled.

import { expect, test } from 'bun:test'

import { invalidate, reactive, refresh, refuse, watch } from '#shared'

const feed = (chunk: string): ReadableStream<string> =>
    new ReadableStream({ start: (stream) => stream.enqueue(chunk) })

const RUNS: Record<string, { body: (run: number) => unknown; serves: string }> =
    {
        'a stream': { body: (run) => feed(`run ${run}`), serves: '["run 1"]' },
        'a promise of a stream': {
            body: async (run) => feed(`run ${run}`),
            serves: '["run 1"]',
        },
        'a plain value': {
            body: (run) => (run === 0 ? feed('run 0') : 'plain'),
            serves: '"plain"',
        },
        'a promise of a plain value': {
            body: (run) =>
                run === 0 ? feed('run 0') : Promise.resolve('plain'),
            serves: '"plain"',
        },
    }

// THE REVERT: start a promoted stream's next run by calling its body for an iterable, and every row but
// the first throws `iterable[Symbol.asyncIterator] is not a function` into the caller or the read.
for (const [name, { body, serves }] of Object.entries(RUNS))
    for (const [trigger, pulled] of [
        ['refresh', refresh],
        ['invalidate', invalidate],
    ] as const)
        test(`${trigger} takes in ${name} from a body that handed back a stream — 9.6, 7.4`, async () => {
            let run = 0
            const value = reactive(() => body(run++))
            watch(() => void value.error())
            await Bun.sleep(2)
            expect(JSON.stringify(value.get())).toBe('["run 0"]')
            pulled(value)
            // An invalidated value is loaded by the read that follows (7.3).
            try {
                value.get()
            } catch {}
            await Bun.sleep(2)
            expect(JSON.stringify(value.get())).toBe(serves)
        })

// 15.5, 2.4 — THE REVERT is the same one: the throw and the refusal escape to `refresh`'s caller.
for (const [name, failing] of [
    ['a refusal', () => refuse(400, 'no')],
    [
        'a throw',
        () => {
            throw new Error('no')
        },
    ],
    ['a rejection', async () => Promise.reject(new Error('no'))],
] as const)
    test(`refresh keeps ${name} as the value’s failure, over the stream it held — 9.6, 2.4, 15.5`, async () => {
        let run = 0
        const value = reactive((): unknown =>
            run++ === 0 ? feed('held') : failing(),
        )
        watch(() => void value.error())
        await Bun.sleep(2)
        refresh(value)
        await Bun.sleep(2)
        expect(
            `${JSON.stringify(value.get())} ${(value.error() as unknown as Error).message}`,
        ).toBe('["held"] no')
    })

// 9.6 — THE REVERT: drop the `stopStream` from `run`, and the replaced stream's next chunk lands over the
// value that replaced it: `["a","late"], cancelled: false`.
for (const [name, later] of [
    ['plain', (): unknown => 'plain'],
    ['a promise', (): unknown => Bun.sleep(2).then(() => 'plain')],
] as const)
    test(`a stream replaced by ${name} is cancelled and lands no later chunk — 9.6`, async () => {
        const streaming = reactive(true)
        let pushed = (_chunk: string): void => {}
        let cancelled = false
        const value = reactive((): unknown =>
            streaming.get()
                ? new ReadableStream<string>({
                      start: (stream) => {
                          pushed = (chunk) => stream.enqueue(chunk)
                          pushed('a')
                      },
                      cancel: () => {
                          cancelled = true
                      },
                  })
                : later(),
        )
        watch(() => void value.error())
        await Bun.sleep(2)
        value.get()
        streaming.set(false)
        value.get()
        await Bun.sleep(6)
        try {
            pushed('late')
        } catch {
            // A cancelled stream takes no chunk.
        }
        await Bun.sleep(2)
        expect(`${JSON.stringify(value.get())}, cancelled: ${cancelled}`).toBe(
            '"plain", cancelled: true',
        )
    })

/** A stream per run, the latest pushed to by hand: one a reload meets again would be locked. */
function pushed(): {
    stream: () => ReadableStream<number>
    push: (chunk: number) => void
} {
    let push = (_chunk: number): void => {}
    return {
        stream: () =>
            new ReadableStream<number>({
                start: (controller) => {
                    push = (chunk) => controller.enqueue(chunk)
                },
            }),
        push: (chunk) => push(chunk),
    }
}

// 9.6 — A STREAM IS A RUN'S, NOT THE VALUE'S. THE REVERT: keep the stream past a plain answer in `absorb`;
// the dead run's chunk, read by nobody yet, is materialized over it: `[1]` where 99 is due.
for (const [name, answer] of [
    ['plain', (): unknown => 99],
    ['a promise', (): unknown => Promise.resolve(99)],
] as const)
    test(`a value whose stream is replaced by ${name} before its chunk is read serves the answer — 9.6`, async () => {
        const flag = reactive(false)
        const feed = pushed()
        const value = reactive((): unknown =>
            flag.get() ? answer() : feed.stream(),
        )
        watch(() => void value.error())
        await Bun.sleep(3)
        feed.push(1)
        await Bun.sleep(3)
        flag.set(true)
        await Bun.sleep(3)
        expect(value.get()).toBe(99)
    })

// 9.6, 11.12 — THE REVERT: leave the stream in `adoptAnswer` to `forwardStream`; the adoption is let go of at
// the adopted stream's first chunk, and the value stops at `[10,11]`.
test('a value whose stream is replaced by a streaming value follows it — 9.6, 11.12', async () => {
    const flag = reactive(false)
    const own = pushed()
    const other = pushed()
    const inner = reactive((): unknown => other.stream())
    watch(() => void inner.error())
    const value = reactive((): unknown => (flag.get() ? inner : own.stream()))
    watch(() => void value.error())
    await Bun.sleep(3)
    own.push(1)
    other.push(10)
    await Bun.sleep(3)
    value.get()
    flag.set(true)
    await Bun.sleep(3)
    const served: string[] = []
    for (const chunk of [11, 12]) {
        other.push(chunk)
        await Bun.sleep(3)
        served.push(JSON.stringify(value.get()))
    }
    expect(served).toEqual(['[10,11]', '[10,11,12]'])
})

// 9.10 — NO STREAM'S WAKE IS ANOTHER'S TO LOSE. Landed and turned away from in one task, over every microtask
// the turn could fall in. THE REVERT: null the stream in `mirror` with its wake queued, and read it unguarded
// in `wakeStreams`; `cell.stream.waking` of null throws there, and the test fails on it.
test('a stream turned away from with its wake queued keeps no other stream from waking — 9.10', async () => {
    for (let turns = 0; turns < 12; turns += 1) {
        const flag = reactive(false)
        const inner = reactive(7)
        const own = pushed()
        const value = reactive((): unknown =>
            flag.get() ? inner : own.stream(),
        )
        watch(() => void value.get())
        await Bun.sleep(2)
        own.push(1)
        await Bun.sleep(2)
        own.push(2)
        for (let turn = 0; turn < turns; turn += 1) await null
        flag.set(true)
        value.get()
        await Bun.sleep(2)
        const other = pushed()
        const streaming = reactive((): unknown => other.stream())
        let woken = 0
        watch(() => {
            try {
                streaming.get()
            } finally {
                woken += 1
            }
        })
        await Bun.sleep(2)
        const before = woken
        other.push(1)
        await Bun.sleep(4)
        expect(`${turns}: ${value.get()}, ${woken - before} woken`).toBe(
            `${turns}: 7, 1 woken`,
        )
    }
})

// 2.2, 9.6 — A STREAM THAT CANNOT BE READ IS THE BODY'S FAILURE. THE REVERT: read it unguarded in
// `promoteToStream`; `getReader` throws out of the run and stops the watch, and no error stands.
test('a body answering a locked stream refuses — 2.2, 9.6', async () => {
    for (const promised of [false, true]) {
        const flag = reactive(false)
        const locked = new ReadableStream()
        locked.getReader()
        const value = reactive((): unknown =>
            !flag.get() ? 1 : promised ? Promise.resolve(locked) : locked,
        )
        let told = 0
        const stop = watch(() => {
            value.error()
            told += 1
        })
        flag.set(true)
        await Bun.sleep(2)
        expect(`${value.error()}, served ${value.peek()}`).toContain(
            'locked, served 1',
        )
        expect(value.busy()).toBe(false)
        flag.set(false)
        await Bun.sleep(2)
        expect(`${value.error()}, told ${told > 1}`).toBe(
            'undefined, told true',
        )
        stop()
    }
})

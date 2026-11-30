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

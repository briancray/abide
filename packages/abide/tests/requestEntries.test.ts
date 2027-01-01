// 11.32, 12.14 AND 12.17 — A REQUEST'S ENTRIES END WITH IT. A handler's entry over a `global` memo
// adopts the memo's value, and left wired every request ever served stood on that value's reader
// list, each one woken by every refresh of it. Nothing a caller reads says so, so what is gated is
// the readers left and the wakes a refresh makes.

import { expect, test } from 'bun:test'

import { installServer } from '#server/installServer.ts'
import { inReleasedScope } from '#server/requestScope.ts'
import { reactive, refresh } from '#shared'
import { CELL } from '#shared/reactive/CELL.ts'
import { type HoldsCell } from '#shared/reactive/cellShape.ts'
import { keyedOf, type Memo } from '#shared/reactive/createMemo.ts'
import { keyedValue, memo } from '#shared/reactive/index.ts'
import type { Keyed } from '#shared/reactive/Keyed.ts'
import { collectWatches, unowned } from '#shared/reactive/watch.ts'
import { rpc } from '#shared/rpc.ts'
import { WORK } from '#shared/WORK.ts'

import { inMemoryApp } from './inMemoryApp.ts'

installServer()

const PASS = { middleware: [(next: () => unknown) => next()] } as never

/** How many live subscriptions stand on the one entry of `kept`, a `global` memo taking no args. */
function readersOf(kept: unknown): number {
    const entries = (
        keyedOf(kept as Memo<unknown>) as Keyed<unknown, undefined>
    ).entries
    let readers = 0
    for (const entry of entries.values())
        for (const reader of (entry as unknown as HoldsCell)[CELL].readers)
            if (reader.alive) readers += 1
    return readers
}

function request(path: string): Request {
    return new Request(`http://app/${path}`)
}

// THE REVERT: drop the `owned` from `createKeyed` — `readers: 3, wakes: 3`.
test('a finished request leaves nothing on a global memo its handler answered — 12.14', async () => {
    const following = memo(() => ['ada'], {
        global: true,
        tags: ['request-entries-following'],
    })
    const getFollowing = rpc(following as never, PASS) as () => Promise<
        string[]
    >
    for (const path of ['a', 'b', 'c'])
        await inReleasedScope(request(path), async () => {
            expect(await getFollowing()).toEqual(['ada'])
        })
    const before = WORK.wakes
    refresh({ tags: ['request-entries-following'] })
    await Bun.sleep(0)
    expect(
        `readers: ${readersOf(following)}, wakes: ${WORK.wakes - before}`,
    ).toBe('readers: 0, wakes: 0')
})

// THROUGH AN APP, by each way one answers: what `run` and `fetch` opened is released as each ends,
// and a stop has nothing left to end. THE REVERT: the `owned` again — `wakes: 6, stopped: 6`.
test('an app holds nothing of the requests it answered — 11.32, 12.14', async () => {
    const following = memo(() => ['ada'], {
        global: true,
        tags: ['request-entries-app'],
    })
    const getFollowing = rpc(following as never, PASS) as () => Promise<
        string[]
    >
    const app = await inMemoryApp({
        'getFollowing.rpc.ts': { default: getFollowing },
    })
    for (let index = 0; index < 3; index += 1) {
        expect(await app.run(async () => await getFollowing())).toEqual(['ada'])
        const answered = await app.fetch(request('getFollowing'))
        expect(await answered.json()).toEqual(['ada'])
    }
    const wakes = async (): Promise<number> => {
        const before = WORK.wakes
        refresh({ tags: ['request-entries-app'] })
        await Bun.sleep(0)
        return WORK.wakes - before
    }
    const served = await wakes()
    await app.stop()
    expect(`wakes: ${served}, stopped: ${await wakes()}`).toBe(
        'wakes: 0, stopped: 0',
    )
})

// A load no one awaited is read to its end, and adopts as it lands. What its entry is not released
// ahead of is `muxScope.test.ts`'s: an `await` subscribes a turn after its reach, and without the
// `settledOf` in `createKeyed` the rung that one waits on runs again and hangs. THE REVERT: drop the
// `owned` — `readers: 1`.
test('a call still in flight as its request ends lets go once it lands — 12.14', async () => {
    const following = memo(() => ['ada'], { global: true })
    let open = (): void => {}
    const held = new Promise<void>((done) => {
        open = done
    })
    const getFollowing = rpc(
        following as never,
        {
            middleware: [
                async (next: () => unknown) => {
                    await held
                    return next()
                },
            ],
        } as never,
    ) as unknown as () => Promise<string[]>
    let answer: Promise<string[]> | undefined
    await inReleasedScope(request('a'), async () => {
        answer = getFollowing()
    })
    open()
    expect(await answer).toEqual(['ada'])
    await Bun.sleep(1)
    expect(`readers: ${readersOf(following)}`).toBe('readers: 0')
})

// THE REVERT: have `instanceOf` in `scoped.ts` build with `filed.make` alone — `readers: 1`.
test('an instance first reached where nothing owns it is still its request’s — 12.17', async () => {
    const following = memo(() => ['ada'], { global: true })
    const getFollowing = rpc(following as never, PASS) as () => Promise<
        string[]
    >
    await inReleasedScope(request('a'), async () => {
        await unowned(() => getFollowing())
    })
    expect(`readers: ${readersOf(following)}`).toBe('readers: 0')
})

// THE REVERT: drop the `orphan` from `release` in `Keyed.ts` — `released: 1`.
test('an entry its ttl released leaves the value it adopted — 12.21', async () => {
    const following = memo(() => ['ada'], { global: true })
    const shown = memo(() => following(), { ttl: 5 })
    await shown()
    const held = readersOf(following)
    await Bun.sleep(40)
    expect(`held: ${held}, released: ${readersOf(following)}`).toBe(
        'held: 1, released: 0',
    )
})

// 11.34 — A `global` MEMO DECLARED IN A REQUEST KEEPS ITS ENTRIES past it. THE REVERT: drop the
// `global` arm from `createKeyed`'s `owned` — `runs: 2`.
test('a global memo declared in a request outlives it — 11.34', async () => {
    let runs = 0
    let kept: (() => Promise<number>) | undefined
    await inReleasedScope(request('a'), async () => {
        kept = memo(
            () => {
                runs += 1
                return runs
            },
            { global: true },
        )
        await kept()
    })
    await (kept as () => Promise<number>)()
    expect(`runs: ${runs}`).toBe('runs: 1')
})

// THE REVERT: drop the `orphan` from `createKeyed`'s `owned` — `readers: 1`.
test('an entry something outside its owner reads stays wired until that reader stops — 12.14', async () => {
    const level = reactive(1)
    const setup: (() => void)[] = []
    const previous = collectWatches(setup)
    const doubled = keyedValue(() => level)
    const entry = doubled()
    collectWatches(previous)
    const seen: number[] = []
    const stop = entry.watch((value: number) => {
        seen.push(value)
    })
    for (const end of setup) end()
    level.set(2)
    await Bun.sleep(0)
    stop()
    const readers = (level as unknown as HoldsCell)[CELL].readers
    expect(`seen: ${seen.join(',')}, readers: ${readers.length}`).toBe(
        'seen: 1,2, readers: 0',
    )
})

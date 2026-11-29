// 16.108, 13.4, 11.12 — A HANDLER BEHIND RUNGS, CALLED IN PROCESS, FOLLOWS ITS VALUE as one with none
// does: once the rungs admit the call, the entry the call reads adopts the handler's value for those
// args, so a `memo.refresh` or an `rpc.refresh` moves the reader rather than leaving it on the
// snapshot the rungs answered with.

import { expect, test } from 'bun:test'

import { rpc } from '#server'
import { flushSync, memo, reactive, watch } from '#shared'
import type { Reactive } from '#shared/reactive/Reactive.ts'

/** A board memo counting its runs, an `rpc` over it, and a body reading the call in a `watch`. */
async function followed(middleware: boolean) {
    let runs = 0
    const boards = memo(() => {
        runs += 1
        return runs
    })
    const getBoards = rpc(
        boards,
        middleware ? { middleware: [(next) => next()] } : undefined,
    )
    const counted = { bodyRuns: 0 }
    const read = reactive(async () => {
        counted.bodyRuns += 1
        return await getBoards()
    })
    const seen: unknown[] = []
    const stop = watch(() => {
        seen.push(read.get())
    })
    await read
    await Bun.sleep(0)
    flushSync()
    return { boards, getBoards, seen, stop, read, counted }
}

/** Waits out the settle a refresh starts, and flushes what it woke. */
async function settled(read: Reactive<unknown>): Promise<void> {
    await read
    await Bun.sleep(0)
    flushSync()
}

// THE REVERT: hand the rungs' answer back settled from `rpc`'s `answer` rather than `adopting` the
// value the center reached; the reader behind a rung stays at `1` through both refreshes where `3` is
// due, and the work below reads `0 0 1` where `1 1 2` is due.
test('a call behind rungs follows memo.refresh and rpc.refresh — 16.108, 13.4', async () => {
    for (const middleware of [false, true]) {
        const { boards, getBoards, seen, stop, read } =
            await followed(middleware)
        boards.refresh()
        await settled(read)
        getBoards.refresh()
        await settled(read)
        stop()
        expect([middleware, seen.at(-1)]).toEqual([middleware, 3])
    }
})

// THE WORK: a refresh runs the body reading the call behind the rung, and the watch over it, once
// each, as it does with none. Counted as runs rather than `WORK.wakes`, which counts the adoption's
// own mirror too.
test('a refresh reruns a reader behind rungs as often as one with none — 16.108', async () => {
    const work: string[] = []
    for (const middleware of [false, true]) {
        const { boards, seen, stop, read, counted } = await followed(middleware)
        const before = { bodyRuns: counted.bodyRuns, watchRuns: seen.length }
        boards.refresh()
        await settled(read)
        stop()
        work.push(
            `${counted.bodyRuns - before.bodyRuns} ${seen.length - before.watchRuns} ${seen.at(-1)}`,
        )
    }
    expect(work).toEqual(['1 1 2', '1 1 2'])
})

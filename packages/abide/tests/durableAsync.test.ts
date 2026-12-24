// 18.46, 18.47 — A SERVED VALUE KEPT IN A LOG READ ASYNCHRONOUSLY (`store.redis`): a version is named
// by this process as the number after the last it knows and written behind, each append made only
// where that number is still free; two processes naming the same number meet as a conflict, and the
// one that lost applies its change over the other's and writes the result whole. A log shared in
// memory, answering every read a turn later, stands for the server two processes share.

import { afterEach, expect, jest, test } from 'bun:test'

import { RedisClient } from 'bun'

import { onStart, store } from '#server'
import type { BootedApp } from '#server/createApp.ts'
import { inOpenScope, releaseScope, scopeFor } from '#server/requestScope.ts'
import { patchesSince, versionOf } from '#server/versionOf.ts'
import { flushSync, memo } from '#shared'
import type { Logged, LogStore } from '#shared/ledger.ts'
import {
    abortStopSignal,
    appBoots,
    appStopped,
    renewStopSignal,
} from '#shared/reactive/abortSignal.ts'
import { keyedOf } from '#shared/reactive/createMemo.ts'
import type { Reactive } from '#shared/reactive/Reactive.ts'

import { elapse } from './elapse.ts'
import { HANG_MILLISECONDS } from './HANG_MILLISECONDS.ts'
import { inMemoryApp } from './inMemoryApp.ts'

afterEach(() => {
    jest.useRealTimers()
})

const entryOf = (made: unknown): Reactive<unknown> =>
    (keyedOf(made) as () => Reactive<unknown>)()

/** One log two processes share, every answer a turn late, and a watch each append wakes. */
function sharedLog() {
    const records: Logged<unknown>[] = []
    const listeners = new Set<() => void>()
    const later = async <Value>(value: () => Value): Promise<Value> => {
        await Bun.sleep(1)
        return value()
    }
    const appended = (entry: unknown, at: number): number => {
        records.push({ seq: records.length + 1, at, entry })
        for (const listener of listeners) queueMicrotask(listener)
        return records.length
    }
    const face = (): LogStore & {
        get: () => undefined
        set: () => void
    } => ({
        get: () => undefined,
        set: () => {},
        append: (entry, _key, at) => later(() => appended(entry, at)),
        appendAt: (entry, expected, at) =>
            later(() =>
                records.length === expected ? appended(entry, at) : undefined,
            ),
        since: (seq) => later(() => records.slice(seq, seq + 256)),
        last: () => later(() => records.length),
        position: () => 0,
        trim: () => {},
        watch: (changed) => {
            listeners.add(changed)
            return () => listeners.delete(changed)
        },
    })
    return { records, face }
}

const shelfOver = (kept: unknown) =>
    memo(() => ['dune'], {
        global: true,
        store: () => kept as never,
    })

/** Turns until `done` holds, or the wait is a hang. */
async function until(done: () => boolean): Promise<void> {
    const deadline = Date.now() + HANG_MILLISECONDS
    while (!done() && Date.now() < deadline) {
        await Bun.sleep(5)
        flushSync()
    }
}

// THE REVERT: answer `null` from `chainOf` where the log's `last` is a promise (the sync-only chain
// this replaced); the reopened value's version is a process-counter number, not 2, and no record of
// the patch is in the log.
test('a log read asynchronously records each change, and a reopened value stands at its last — 18.46', async () => {
    const { records, face } = sharedLog()
    const first = shelfOver(face())
    await first()
    const before = entryOf(first)
    versionOf(before)
    await until(() => records.length === 1)
    first.patch((titles: string[]) => {
        titles.push('emma')
    })
    flushSync()
    const named = versionOf(before)
    await until(() => records.length === 2)

    const reopened = shelfOver(face())
    expect(await reopened()).toEqual(['dune'])
    const after = entryOf(reopened)
    versionOf(after)
    await until(() => records.length === 3)
    expect(
        `named: ${named}, records: ${records.length}, patch: ${JSON.stringify(records[1]?.entry)}`,
    ).toBe(
        'named: 2, records: 3, patch: {"ops":[{"op":"add","path":"/-","value":"emma"}]}',
    )
})

// 18.47 — BOTH PROCESSES NAME VERSION 2 before either append lands: the log takes one, and the other
// applies its change over that one's and writes the value whole at 3, which both then stand at. THE
// REVERT: drop `reconcile`'s merge, taking the log's value as it stands; the loser's change is lost,
// both standing at `clay,dune`.
test('two processes naming one version meet as a conflict, and both stand at the merge — 18.47', async () => {
    const { records, face } = sharedLog()
    const here = shelfOver(face())
    const there = shelfOver(face())
    await here()
    await there()
    const hereEntry = entryOf(here)
    const thereEntry = entryOf(there)
    versionOf(hereEntry)
    await until(() => records.length === 1)
    versionOf(thereEntry)
    await until(() => versionOf(thereEntry) === 1)
    here.patch((titles: string[]) => {
        titles.push('emma')
    })
    there.patch((titles: string[]) => {
        titles.push('clay')
    })
    flushSync()
    const hereNamed = versionOf(hereEntry)
    const thereNamed = versionOf(thereEntry)
    await until(
        () =>
            (hereEntry.peek() as string[]).length === 3 &&
            (thereEntry.peek() as string[]).length === 3 &&
            versionOf(hereEntry) === versionOf(thereEntry),
    )
    const sorted = (values: unknown) => [...(values as string[])].sort()
    expect(
        `named: ${hereNamed},${thereNamed}; here: ${sorted(hereEntry.peek())}; there: ${sorted(thereEntry.peek())}; at: ${versionOf(hereEntry)},${versionOf(thereEntry)}`,
    ).toBe('named: 2,2; here: clay,dune,emma; there: clay,dune,emma; at: 3,3')
    // A follower standing at the number the loser named is sent the value, not the winner's patch.
    const loser =
        (records[1]?.entry as { ops: { value: string }[] }).ops[0]?.value ===
        'emma'
            ? thereEntry
            : hereEntry
    expect(patchesSince(loser, 2)).toBeUndefined()
})

const URL = process.env.ABIDE_REDIS_URL

// 18.46, 18.45 — AGAINST A REAL SERVER, one served value on two connections: a change through one is
// appended by the script, heard through the keyspace watch on the other, and applied at its number.
// THE REVERT: drop `unwatchStore` from `chainOf`; the value's own re-read races the log, each undoing
// the other as a record of its own, and `emma` is appended a few hundred times in two seconds.
test.skipIf(URL === undefined)(
    'a value kept in redis is appended to, and heard on another connection — 18.46',
    async () => {
        const name = `durable-redis-${Date.now()}`
        const clients = [
            new RedisClient(URL as string),
            new RedisClient(URL as string),
        ]
        const here = shelfOver(store.redis(clients[0] as RedisClient, name))
        const there = shelfOver(store.redis(clients[1] as RedisClient, name))
        await here()
        await there()
        const hereEntry = entryOf(here)
        const thereEntry = entryOf(there)
        versionOf(hereEntry)
        await until(() => versionOf(hereEntry) === 1)
        versionOf(thereEntry)
        await until(() => versionOf(thereEntry) === 1)
        here.patch((titles: string[]) => {
            titles.push('emma')
        })
        flushSync()
        const named = versionOf(hereEntry)
        await until(() => (thereEntry.peek() as string[]).length === 2)
        expect(
            `named: ${named}; there: ${thereEntry.peek()} at ${versionOf(thereEntry)}`,
        ).toBe('named: 2; there: dune,emma at 2')
        for (const client of clients) client.close()
    },
)

/** A log answering at once, whose `appendAt`, `since` and `trim` can each be made to throw or reject. */
function failingLog() {
    const records: Logged<unknown>[] = []
    const asked = { since: 0, appendAt: 0 }
    const broken: { on: string | undefined; late: boolean } = {
        on: undefined,
        late: false,
    }
    const answer = <Value>(name: string, value: () => Value) => {
        if (broken.on !== name) return value()
        if (broken.late)
            return Bun.sleep(20).then(() => {
                throw new Error('the log is down')
            }) as never
        throw new Error('the log is busy')
    }
    const kept = {
        get: () => undefined,
        set: () => {},
        append: () => 0,
        appendAt: (entry: unknown, expected: number, at: number) => {
            asked.appendAt += 1
            return answer('appendAt', () => {
                if (records.length !== expected) return undefined
                records.push({ seq: records.length + 1, at, entry })
                return records.length
            })
        },
        since: (seq: number) => {
            asked.since += 1
            return answer('since', () => records.slice(seq, seq + 256))
        },
        last: () => records.length,
        position: () => 0,
        trim: () => {},
        watch: () => () => {},
    }
    return { records, kept, asked, broken }
}

const addTo = (shelf: ReturnType<typeof shelfOver>, title: string): void => {
    shelf.patch((titles: string[]) => {
        titles.push(title)
    })
    flushSync()
}

// THE REVERT: open the watch owned in `chainOf`; the request it was first asked in ends it, and the log
// holds 1 record where 2 are due.
test('a change after the request a value was first versioned in is recorded — 18.42', async () => {
    const { records, kept } = failingLog()
    const shelf = shelfOver(kept)
    await shelf()
    const scope = scopeFor(
        new Request('http://app.test/'),
        undefined,
        undefined as never,
    )
    inOpenScope(scope, () => versionOf(entryOf(shelf)))
    releaseScope(scope)
    addTo(shelf, 'emma')
    await until(() => records.length === 2)
    expect(records.length).toBe(2)
})

// THE REVERT: call the store outside `settle`'s `try`; the throw is the patch's, and nothing is written
// again: 1 record where 3 are due.
test('a log that throws as it is appended to is written to again — 18.46', async () => {
    const { records, kept, broken } = failingLog()
    const shelf = shelfOver(kept)
    await shelf()
    versionOf(entryOf(shelf))
    broken.on = 'appendAt'
    addTo(shelf, 'emma')
    broken.on = undefined
    addTo(shelf, 'clay')
    await until(() => records.length === 3)
    expect(records.length).toBe(3)
})

// THE REVERT: only clear `busy` where a look fails; what was named while it read is never written, and
// the log holds 1 record where 2 are due.
test('a change made while a look that fails is in flight is written — 18.46', async () => {
    const { records, kept, asked, broken } = failingLog()
    const shelf = shelfOver(kept)
    await shelf()
    versionOf(entryOf(shelf))
    broken.on = 'since'
    broken.late = true
    const looked = asked.since
    await until(() => asked.since > looked)
    addTo(shelf, 'emma')
    const deadline = Date.now() + HANG_MILLISECONDS
    while (records.length < 2 && Date.now() < deadline) await Bun.sleep(20)
    expect(records.length).toBe(2)
})

// 47.10 — A STOP CLOSES THE DATABASE AND RENEWS THE SIGNAL, within a tick of the clock. Until the value is used
// again nothing asks its log — neither the clock, nor the retry of an append that failed, nor the watch. THE
// REVERT: look wherever the signal is not aborted; the log is asked 2 times and appended to once, where 0 are due.
test('a log is not asked once the app has stopped, until it is used again — 47.10', async () => {
    jest.useFakeTimers()
    const { kept, records, asked, broken } = failingLog()
    const watching = new Set<() => void>()
    const shelf = shelfOver({
        ...kept,
        watch: (changed: () => void) => {
            watching.add(changed)
            return () => watching.delete(changed)
        },
    })
    await shelf()
    versionOf(entryOf(shelf))
    broken.on = 'appendAt'
    addTo(shelf, 'emma')
    abortStopSignal()
    renewStopSignal()
    broken.on = undefined
    const before = { since: asked.since, records: records.length }
    for (const changed of watching) changed()
    await elapse(2_200)
    expect(
        `asked ${asked.since - before.since}, appended ${records.length - before.records}`,
    ).toBe('asked 0, appended 0')
    versionOf(entryOf(shelf))
    await elapse(2_200)
    expect(records.length - before.records).toBe(1)
})

// 18.45 — THE REVERT: hand `log.watch` the chain itself, or arm the clock inside `chainOf`; 20 of the
// 20 entries dropped are still held, where a few a stack scan finds are the most that may be.
test('an entry let go is asked nothing more, and is held by neither its clock nor its watch — 18.45', async () => {
    // Held as `sqlLog`'s module map and redis's subscriber hold what they are handed.
    const watching = new Set<() => void>()
    const held: WeakRef<object>[] = []
    const opened = async (): Promise<void> => {
        for (let at = 0; at < 20; at += 1) {
            const { kept } = failingLog()
            const shelf = shelfOver({
                ...kept,
                watch: (changed: () => void) => {
                    watching.add(changed)
                    return () => watching.delete(changed)
                },
            })
            await shelf()
            versionOf(entryOf(shelf))
            held.push(new WeakRef(entryOf(shelf)))
        }
    }
    await opened()
    const deadline = Date.now() + HANG_MILLISECONDS
    const alive = () => held.filter((each) => each.deref() !== undefined).length
    while ((alive() > 3 || watching.size > 3) && Date.now() < deadline) {
        await Bun.sleep(100)
        Bun.gc(true)
    }
    expect(alive()).toBeLessThanOrEqual(3)
    expect(watching.size).toBeLessThanOrEqual(3)
})

// 47.10, 18.45 — AN APP BOOTED AGAIN HEARS ITS LOGS, whether or not anything asks a value's version first. THE
// REVERT: ask only what was used since the stop; the record is never heard, 0 looks.
test('a log is asked again once an app boots, read or not — 47.10, 18.45', async () => {
    jest.useFakeTimers()
    const { kept, asked } = failingLog()
    const shelf = shelfOver(kept)
    await shelf()
    versionOf(entryOf(shelf))
    abortStopSignal()
    renewStopSignal()
    const stopped = asked.since
    await elapse(1_200)
    expect(asked.since - stopped).toBe(0)
    appBoots()
    await elapse(1_200)
    expect(asked.since - stopped).toBeGreaterThan(0)
    // The memo is an app's module export, alive for as long as the app is: held here to the end, or
    // the engine lets the local go after its last use and the chain heard weakly goes with it.
    expect(keyedOf(shelf)).toBeDefined()
})

// 47.11 — THE REVERT: arm a retry for each look that fails; one more stands each second, 14 tries where 5 is
// the most the second apart they are due.
test('an append that keeps failing is tried once a second — 47.11', async () => {
    jest.useFakeTimers()
    const { kept, asked, broken } = failingLog()
    const shelf = shelfOver(kept)
    await shelf()
    versionOf(entryOf(shelf))
    broken.on = 'appendAt'
    addTo(shelf, 'ada')
    const from = asked.appendAt
    await elapse(4_300)
    broken.on = undefined as never
    expect(asked.appendAt - from).toBeLessThan(6)
})

// 47.10 — THE REVERTS: boot without saying so; what the last app's stop closed stays so for this one, `after true`.
// Say so before booting; a boot that throws opens what the stop closed, `refused false`.
test('an app booted after another stopped is standing — 47.10', async () => {
    const first = (await inMemoryApp({})) as BootedApp
    await first.stop()
    const between = appStopped()
    const unfile = onStart(async () => {
        throw new Error('no database')
    })
    const failing = await inMemoryApp({}).catch(() => undefined)
    unfile()
    const refused = appStopped()
    await using _second = (await inMemoryApp({})) as BootedApp
    expect(
        `between ${between}, refused ${failing === undefined && refused}, after ${appStopped()}`,
    ).toBe('between true, refused true, after false')
})

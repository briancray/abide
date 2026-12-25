// 58 — A LEDGER: appended in order and numbered, deduplicated by key, gated by a schema, read from a
// position or a named cursor that resumes where its reader left off, kept in memory or in
// `store.database` one row per entry, and trimmed to `retain` without a copy per write.

import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'

import { job, store } from '#server'
import {
    jsonSchema,
    ledger,
    type Logged,
    type LogStore,
    reactive,
} from '#shared'
import { RPC_SOURCE } from '#shared/RPC_SOURCE.ts'

import { HANG_MILLISECONDS } from './HANG_MILLISECONDS.ts'
import { inMemoryApp } from './inMemoryApp.ts'

/**
 * The numbers of the entries `log` keeps, in order: read from 0 until a turn passes with nothing
 * more handed on, since a read waits past the last entry rather than ending (58.5).
 */
async function keptIn(
    log: (from?: number) => ReadableStream<{ seq: number }>,
): Promise<string> {
    const reader = log(0).getReader()
    const seqs: number[] = []
    for (;;) {
        const next = await Promise.race([
            reader.read(),
            Bun.sleep(5).then(() => undefined),
        ])
        if (next === undefined || next.done) break
        seqs.push(next.value.seq)
    }
    await reader.cancel()
    return seqs.join(',')
}

/** The first `count` entries `stream` hands on, then the stream let go. */
async function taken<Entry>(
    stream: ReadableStream<Entry>,
    count: number,
): Promise<Entry[]> {
    const reader = stream.getReader()
    const out: Entry[] = []
    while (out.length < count) {
        const { value, done } = await reader.read()
        if (done) break
        out.push(value)
    }
    await reader.cancel()
    return out
}

// 58.1 — A LEDGER IS ITS BINDING, not a name: two modules share one by importing it, and two calls
// share entries only through a store. THE REVERT: one memory log for the module, and `other: 2`.
test('each ledger call answers a ledger of its own — 58.1', async () => {
    const first = await ledger<string>().append('opened')
    const other = await ledger<string>().append('opened')
    expect(`first: ${first}, other: ${other}`).toBe('first: 1, other: 1')
})

// 58.2 — EACH APPEND IS NUMBERED ONE PAST THE LAST, and kept after every entry before it. THE
// REVERT: number from the store's count rather than its last, and a trimmed ledger reuses a number.
test('appends are numbered in order, each kept after the last — 58.2', async () => {
    const deals = ledger<string>()
    expect(`kept: ${await keptIn(deals)}`).toBe('kept: ')
    const first = await deals.append('opened')
    const second = await deals.append('won')
    expect(`${first}, ${second}, kept: ${await keptIn(deals)}`).toBe(
        '1, 2, kept: 1,2',
    )
})

// 58.8 — A LEDGER HOLDS NO COPY OF WHAT ITS STORE KEEPS: constructing one asks the store nothing, so
// a ledger of a million rows only appended to and read by a cursor costs no memory for them. THE
// REVERT: ask the store for its last number as the ledger is built, and `asked: 1`.
test('a ledger reads nothing from its store until it is appended to or read — 58.8', async () => {
    let asked = 0
    const counted = (inner: LogStore): LogStore => ({
        ...inner,
        since: (seq) => {
            asked += 1
            return inner.since(seq)
        },
        last: () => {
            asked += 1
            return inner.last()
        },
    })
    const db = new Database(':memory:')
    const activity = ledger<string>({
        store: counted(store.database(db, 'activity')),
    })
    expect(`asked: ${asked}`).toBe('asked: 0')
    await activity.append('Call')
    expect(`kept: ${await keptIn(activity)}`).toBe('kept: 1')
})

// 58.5 AND 9.6 — A LEDGER'S READ IS A VALUE THROUGH A BODY: the stream a call answers is accumulated
// by the value that hands it back, and an append reaches it as one more entry. THE REVERT: end the
// read past the last entry; the value holds what was kept when it was read, and `after: 1`.
test('a value whose body reads a ledger holds every entry, and each append — 58.5, 9.6', async () => {
    const calls = ledger<string>()
    await calls.append('Ada')
    const listed = reactive(() => calls())
    await Bun.sleep(5)
    expect(`before: ${listed.get().length}`).toBe('before: 1')
    await calls.append('Grace')
    await Bun.sleep(5)
    expect(`after: ${listed.get().length}`).toBe('after: 2')
})

// 58.3 — WHAT THE SCHEMA REFUSES IS KEPT NOWHERE, and `append` rejects as an `Rpc` refuses the args it
// cannot take. THE REVERTS: append before the gate, and `kept: 1`; throw a `TypeError`, `undefined`.
test('an entry the schema refuses is not kept and the append rejects — 58.3', async () => {
    const amounts = ledger({
        schema: jsonSchema<number>({ type: 'number' }),
    })
    let status: unknown
    try {
        await amounts.append('ten' as never)
    } catch (thrown) {
        status = (thrown as { status?: number }).status
    }
    expect(`${status}, kept: ${await keptIn(amounts)}`).toBe('422, kept: ')
})

// 58.4 — A KEY APPENDED ONCE IS NOT APPENDED AGAIN: the outbox's resend of one call is one entry.
// THE REVERT: drop the key lookup, and `again: 2`.
test('an append under a key already kept keeps nothing and answers its number — 58.4', async () => {
    const calls = ledger<string>()
    const once = await calls.append('save d2', { key: 'k1' })
    const again = await calls.append('save d2', { key: 'k1' })
    expect(`once: ${once}, again: ${again}, kept: ${await keptIn(calls)}`).toBe(
        'once: 1, again: 1, kept: 1',
    )
})

// 58.5, 58.7 — A LEDGER CALLED HANDS ON EVERY ENTRY PAST ITS POSITION, IN ORDER, AND WAITS FOR THE NEXT: an
// entry appended while it waits is handed on. THE REVERT: end the stream past the last, and only
// two entries arrive.
test('a read hands on every entry past its position, and waits for the next — 58.5, 58.7', async () => {
    const feed = ledger<string>()
    await feed.append('a')
    await feed.append('b')
    const reading = taken(feed(), 3)
    const writer = feed.writable.getWriter()
    await writer.write('c')
    writer.releaseLock()
    const read = await reading
    expect(read.map((logged) => `${logged.seq}:${logged.entry}`)).toEqual([
        '1:a',
        '2:b',
        '3:c',
    ])
    const later = await taken(feed(2), 1)
    expect(later[0]?.entry).toBe('c')
})

// 58.6 — A NAMED CURSOR RESUMES PAST WHAT ITS READER FINISHED: an entry is finished once the reader
// asks for the next, so the entry it was handed last is handed again. THE REVERT: move the cursor as
// each entry is handed on, and the second read starts at `c`.
test('a named cursor resumes at the entry its reader had not finished — 58.6', async () => {
    const work = ledger<string>()
    for (const entry of ['a', 'b', 'c']) await work.append(entry)
    const first = await taken(work({ cursor: 'scorer' }), 2)
    const second = await taken(work({ cursor: 'scorer' }), 2)
    expect(first.map((logged) => logged.entry)).toEqual(['a', 'b'])
    expect(second.map((logged) => logged.entry)).toEqual(['b', 'c'])
})

// 58.9 — IN `store.database` A LEDGER IS ONE ROW PER ENTRY, its cursors beside them, and a second
// ledger over the same file reads what the first kept. THE REVERT: keep the log as the store's one
// JSON value, and `rows: 0`.
test('a ledger in store.database keeps a row per entry, and its cursors — 58.9', async () => {
    const db = new Database(':memory:')
    const kept = store.database(db, 'activity')
    const activity = ledger<{ kind: string }>({ store: kept })
    await activity.append({ kind: 'Call' })
    await activity.append({ kind: 'Email' })
    await taken(activity({ cursor: 'feed' }), 2)
    const rows = db
        .query('SELECT COUNT(*) AS rows FROM abide_store_log')
        .get() as {
        rows: number
    }
    const reopened = ledger<{ kind: string }>({ store: kept })
    const resumed = await taken(reopened({ cursor: 'feed' }), 1)
    expect(
        `rows: ${rows.rows}, kept: ${await keptIn(reopened)}, resumed: ${resumed[0]?.entry.kind}`,
    ).toBe('rows: 2, kept: 1,2, resumed: Email')
})

// 58.2 — IN `store.database` THE NUMBERS CARRY ON PAST A TRIM that let every entry go, so a reader past
// them is not handed a number it has read. THE REVERT: drop `_trimmed` from `lastSql`, and `next: 1`.
test('store.database numbers on past a trim that let every entry go — 58.2', async () => {
    const kept = store.database(new Database(':memory:'), 'trimmed')
    const log = ledger<string>({ store: kept })
    for (const entry of ['a', 'b', 'c']) await log.append(entry)
    kept.trim(3)
    expect(`next: ${await log.append('d')}`).toBe('next: 4')
})

// 58.18 — `store.database` HEARS WHAT ANOTHER CONNECTION APPENDS: a read waiting past the last entry is
// handed one appended through another `Database` on the file. THE REVERT: drop `watch` from
// `sqlLog`; the read waits out its deadline.
test("a ledger in store.database hears another connection's append — 58.18", async () => {
    const file = `${Bun.env.TMPDIR ?? '/tmp'}/abide-ledger-watch-${crypto.randomUUID()}.sqlite`
    const reading = new Database(file)
    const writing = new Database(file)
    const here = ledger<string>({ store: store.database(reading, 'feed') })
    const there = ledger<string>({ store: store.database(writing, 'feed') })
    await there.append('first')
    const heard = taken(here(1), 1)
    await Bun.sleep(10)
    await there.append('second')
    const entries = await Promise.race([
        heard,
        Bun.sleep(HANG_MILLISECONDS).then(() => []),
    ])
    reading.close()
    writing.close()
    await Bun.file(file).delete()
    expect(entries.map((logged) => logged.entry)).toEqual(['second'])
})

// 58.10, 58.11 — `retain` KEEPS THE LAST ENTRIES AND LETS THE REST GO, and keeping none is refused.
// THE REVERT: drop the trim, and the read from 0 starts at 1.
test('retain keeps the last entries, and under one is refused — 58.10, 58.11', async () => {
    const recent = ledger<number>({ retain: 2 })
    for (let n = 1; n <= 5; n += 1) await recent.append(n)
    const left = await taken(recent(0), 2)
    expect(left.map((logged) => logged.seq)).toEqual([4, 5])
    expect(`kept: ${await keptIn(recent)}`).toBe('kept: 4,5')
    let said = 'built'
    try {
        ledger({ retain: 0 })
    } catch (thrown) {
        said = (thrown as Error).message.includes('58.11') ? 'refused' : 'other'
    }
    expect(said).toBe('refused')
})

// 58.14 — `ttl` IS AN ENTRY'S LIFE FROM ITS APPEND: past it the entry goes, and a read hands on none
// it let go. THE REVERT: drop `expire` from `append` and the read's pull, and `kept: a, b, c`.
test('ttl lets an entry go once its life from the append has passed — 58.14', async () => {
    // A life long enough that a loaded worker cannot let `c` go before the read reaches it.
    const recent = ledger<string>({ ttl: 500 })
    await recent.append('a')
    await recent.append('b')
    await Bun.sleep(600)
    await recent.append('c')
    const kept = await taken(recent(0), 1)
    expect(
        `kept: ${kept.map((logged) => logged.entry).join(', ')}, value: ${await keptIn(recent)}`,
    ).toBe('kept: c, value: 3')
})

// 58.19, 58.14 — THE REVERT: drop the close past the last entry in `read`; the read waits for an append
// that never comes, `waiting` where `ended` is due.
test('a read that is not live ends where every entry has been let go — 58.19, 58.14', async () => {
    const recent = ledger<string>({ ttl: 20 })
    await recent.append('a')
    await recent.append('b')
    await Bun.sleep(50)
    const reader = recent({ live: false, from: 0 }).getReader()
    const said = await Promise.race([
        reader.read().then(({ done }) => (done ? 'ended' : 'handed one on')),
        Bun.sleep(HANG_MILLISECONDS).then(() => 'waiting'),
    ])
    await reader.cancel()
    expect(said).toBe('ended')
})

/** A log two ledgers share, every answer a turn late, `last` failing where `down` says. */
function sharedLate() {
    const entries: Logged<unknown>[] = []
    const state = { down: false, changed: () => {} }
    const later = <Value>(value: () => Value): Promise<Value> =>
        Promise.resolve().then(value)
    const kept: LogStore = {
        append: (entry, _key, at) =>
            later(() => entries.push({ seq: entries.length + 1, at, entry })),
        appendAt: () => undefined,
        since: (seq) => later(() => entries.filter((each) => each.seq > seq)),
        last: () =>
            later(() => {
                if (state.down) throw new Error('blip')
                return entries.at(-1)?.seq ?? 0
            }),
        position: () => 0,
        trim: (through) => {
            while (
                entries.length > 0 &&
                (entries[0] as Logged<unknown>).seq <= through
            )
                entries.shift()
        },
        watch: (changed) => {
            state.changed = changed
            return () => {}
        },
    }
    return { entries, state, kept }
}

// 58.14 — AN ENTRY ANOTHER LEDGER APPENDED EXPIRES HERE TOO. THE REVERT: mark an empty scan
// `POSITIVE_INFINITY`; the read hands on `late`, past its life.
test('an entry another process appends into an empty log is let go — 58.14', async () => {
    const { kept } = sharedLate()
    const here = ledger<string>({ store: kept as never, ttl: 20 })
    // A live read waiting on an empty log has scanned it, and found nothing.
    const waiting = here(0).getReader()
    waiting.read().catch(() => {})
    await Bun.sleep(5)
    await ledger<string>({ store: kept as never }).append('late')
    await Bun.sleep(60)
    const after = here(0).getReader()
    const said = await Promise.race([
        after.read().then(({ value }) => value?.entry),
        Bun.sleep(100).then(() => 'nothing'),
    ])
    await after.cancel()
    await waiting.cancel()
    expect(said).toBe('nothing')
})

// 58.2 — A LOOKUP THAT FAILED IS ONE APPEND'S FAILURE, and keeps nothing. THE REVERTS: keep the rejected
// promise in `known`, and the append after rejects too; look it up after the append, and 2 entries are
// kept where 1 is due. Leave the watch's rejection unhandled, and the test fails on it.
test('an append after one whose store failed is kept, and the failed one is not — 58.2, 58.12', async () => {
    const { entries, state, kept } = sharedLate()
    const calls = ledger<string>({ store: kept as never })
    state.down = true
    const first = await calls.append('lost').then(
        () => 'kept',
        () => 'failed',
    )
    state.changed()
    await Bun.sleep(1)
    state.down = false
    const second = await calls.append('kept').then(
        (seq) => `kept at ${seq}`,
        () => 'failed',
    )
    expect(`${first}, ${second}, holds ${entries.length}`).toBe(
        'failed, kept at 1, holds 1',
    )
})

// 58.15 — A READ PAST WHICH ENTRIES WERE LET GO SAYS SO rather than stepping over them, and a read
// from 0 starts at the oldest kept. THE REVERT: drop the jump check in `read`, and the read from 1
// hands on 4 as if nothing was missed.
test('a read behind entries let go is refused, and a read from 0 is not — 58.15', async () => {
    const recent = ledger<number>({ retain: 2 })
    for (let n = 1; n <= 5; n += 1) await recent.append(n)
    let refusal: { status?: number; message?: string } | undefined
    try {
        await taken(recent(1), 1)
    } catch (thrown) {
        refusal = thrown as { status: number; message: string }
    }
    const fromStart = await taken(recent(0), 1)
    expect(
        `status: ${refusal?.status}, names 2 to 3: ${refusal?.message?.includes('2 to 3')}, from 0: ${fromStart[0]?.seq}`,
    ).toBe('status: 410, names 2 to 3: true, from 0: 4')
})

// 58.16 — A KEY GOES WITH ITS ENTRY: once the entry kept under it is let go, an append under the key
// is a new entry. THE REVERT: keep `keyed` through a trim, and `again: 1`.
test('a key is forgotten with the entry kept under it — 58.16, 58.10', async () => {
    const recent = ledger<string>({ retain: 1 })
    const first = await recent.append('save d2', { key: 'k1' })
    await recent.append('save d3')
    const again = await recent.append('save d2', { key: 'k1' })
    // While entry 3 is kept, a resend under its key is that entry.
    const resent = await recent.append('save d2', { key: 'k1' })
    expect(`first: ${first}, again: ${again}, resent: ${resent}`).toBe(
        'first: 1, again: 3, resent: 3',
    )
})

// 58.9, 18.46 — AN APPEND AT AN EXPECTED NUMBER appends nothing once another has taken it: two
// processes naming one version cannot both write it. THE REVERT: drop the `lastOf` check from
// `store.database`'s `appendAt`; the second append at 0 throws on the number already taken.
test('store.database appends at an expected number only where it is still the last — 58.9, 18.46', () => {
    const kept = store.database(new Database(':memory:'), 'expected')
    const answers = [
        kept.appendAt('first', 0, 1),
        kept.appendAt('second', 0, 2),
        kept.appendAt('second', 1, 3),
    ]
    expect(answers.join(',')).toBe('1,,2')
})

/** Every entry `stream` hands on until it ends, or `still open` after them where 50ms pass first. */
async function untilEnded<Entry>(
    stream: ReadableStream<Logged<Entry>>,
): Promise<string> {
    const reader = stream.getReader()
    const out: string[] = []
    for (;;) {
        const next = await Promise.race([
            reader.read(),
            Bun.sleep(50).then(() => undefined),
        ])
        if (next === undefined) {
            await reader.cancel()
            return `${out.join(',')} still open`
        }
        if (next.done) return out.join(',')
        out.push(`${next.value.seq}:${String(next.value.entry)}`)
    }
}

// 58.19 — A READ THAT IS NOT LIVE ENDS AT THE LAST ENTRY HELD AS IT BEGAN: an entry appended once it
// has been pulled is not handed on. THE REVERT: never set `end`, and the read is `still open` with
// `3:c` handed on.
test('a read with live false ends at the last entry held as it began — 58.19', async () => {
    const notes = ledger<string>()
    await notes.append('a')
    await notes.append('b')
    const stream = notes({ live: false })
    const reader = stream.getReader()
    const first = await reader.read()
    await notes.append('c')
    reader.releaseLock()
    const rest = await untilEnded(stream)
    expect(`${first.value?.seq}:${first.value?.entry},${rest}`).toBe('1:a,2:b')
    expect(await untilEnded(notes({ from: 1, live: false }))).toBe('2:b,3:c')
    expect(await untilEnded(ledger<string>()({ live: false }))).toBe('')
})

// 58.19, 58.6 — A CURSOR READ THAT IS NOT LIVE MOVES THE CURSOR AS ANY READ DOES: read to its end, the
// cursor stands past the last entry, and the next read hands on only what was appended since. THE
// REVERT: close the stream before moving the cursor past what it delivered, and the second read
// hands `2:b` on again.
test('a cursor read with live false moves the cursor past every entry it handed on — 58.19, 58.6', async () => {
    const inbox = ledger<string>()
    await inbox.append('a')
    await inbox.append('b')
    const first = await untilEnded(inbox({ cursor: 'digest', live: false }))
    await inbox.append('c')
    const second = await untilEnded(inbox({ cursor: 'digest', live: false }))
    expect(`first: ${first}; second: ${second}`).toBe(
        'first: 1:a,2:b; second: 3:c',
    )
})

const settledWithin = <Value>(asked: Promise<Value>): Promise<string> =>
    Promise.race([
        asked.then(
            () => 'ended',
            (thrown: Error) => thrown.name,
        ),
        Bun.sleep(300).then(() => 'waiting'),
    ])

const readOut = async (read: ReadableStream<unknown>): Promise<void> => {
    for await (const _ of read);
}

// 58.20 — A WAITING READ ENDS WITH THE WORK THAT MADE IT: a job's stop waits on its run (54.20), and a run
// waiting on an entry nobody appends would hold it for ever. THE REVERT: drop `told` from the wait, and
// `waiting`.
test('a job’s stop ends a read its run waits on — 58.20, 54.20', async () => {
    const calls = ledger<string>()
    await calls.append('Ada')
    let read = ''
    const follow = job(
        async () => {
            read = await settledWithin(readOut(calls()))
        },
        { every: 3_600_000 },
    )
    void follow.run()
    await Bun.sleep(5)
    expect(await settledWithin(follow.stop())).toBe('ended')
    expect(read).toBe('AbortError')
})

// 58.20 — A SIGNAL HANDED IN ENDS THE READ WHEREVER IT STANDS, with its reason, and alone. THE REVERT:
// drop `handed` from the pull, and an aborted read ends as `ended`.
test('a read handed a signal errors with its reason — 58.20', async () => {
    const calls = ledger<string>()
    await calls.append('Ada')
    expect(
        await settledWithin(
            readOut(calls({ live: false, signal: AbortSignal.abort() })),
        ),
    ).toBe('AbortError')
    expect(
        await settledWithin(
            readOut(calls({ signal: AbortSignal.timeout(10) })),
        ),
    ).toBe('TimeoutError')
    expect(await settledWithin(readOut(calls()))).toBe('waiting')
})

// 58.20 — WORK WINDING DOWN STILL READS WHAT IS KEPT: the ambient signal ends a wait and nothing else.
// THE REVERT: read `told` where the pull reads `handed`, and `AbortError`.
test('a read that does not wait is not ended by the signal it is made under — 58.20, 58.19', async () => {
    const calls = ledger<string>()
    await calls.append('Ada')
    let read = ''
    const winding = job(
        async (_input, { signal }) => {
            await new Promise((told) => signal.addEventListener('abort', told))
            read = await settledWithin(readOut(calls({ live: false })))
        },
        { every: 3_600_000 },
    )
    void winding.run()
    await Bun.sleep(5)
    await winding.stop()
    expect(read).toBe('ended')
})

// 58.20, 58.18 — A READ OUTSIDE ALL WORK WAITS THROUGH THE APP'S STOP, which ends no read by itself. THE
// REVERT: take 7.20's signal as any other, and `AbortError`.
test('a read made outside all work waits through the app’s stop — 58.20, 58.18', async () => {
    const calls = ledger<string>()
    const app = await inMemoryApp({})
    const read = settledWithin(readOut(calls()))
    await Bun.sleep(5)
    await app.stop()
    expect(await read).toBe('waiting')
})

// 58.20 — A `signal` NAMED IN WHAT WAS SENT IS NO SIGNAL. THE REVERT: hand on the value whole, and the
// read holds an object that is none.
test('a ledger’s rpc args carry no signal to its read — 58.20, 16.123', () => {
    const { args } = (
        ledger<string>() as unknown as {
            [RPC_SOURCE](heard: () => void): {
                args: {
                    '~standard': { validate: (value: unknown) => unknown }
                }
            }
        }
    )[RPC_SOURCE](() => {})
    expect(args['~standard'].validate({ from: 1, signal: {} })).toEqual({
        value: { from: 1 },
    })
})

// 58 — A LEDGER: events appended and never coalesced, read in order from a position or a named cursor,
// kept where its `store` keeps them. A `reactive` holds one value and a later write replaces it (8.10);
// a ledger holds every entry, and a reader that fell behind is handed each one it missed.
//
// THE STORE IS AN APPEND FACE, NOT A VALUE'S: `store.database` keeps a row per entry rather than the whole
// log as one JSON value, so an append costs one row however long the log has grown (58.9). A ledger
// with no store keeps its entries in memory.
//
// CALLING A LEDGER READS IT (58.5): what it answers is a stream, and a page that wants the entries as a value hands that
// stream to a derived `reactive`, which accumulates it (9.6) — `global` where many readers share one read. The
// ledger holds no copy of its entries, so one only appended to and read by a cursor costs no memory
// for the log it keeps, and constructing one reads nothing (58.8).
//
// A READ THAT IS NOT LIVE ENDS (58.19) at the last entry the store held when it was first pulled, so an
// app wanting the whole list as it stands reads the ledger rather than keeping an array beside it.
//
// A NAMED CURSOR MOVES PAST AN ENTRY ONCE ITS READER ASKS FOR THE NEXT (58.6): the stream is pulled one
// entry at a time, so taking the next is the reader saying it is done with the last. A reader that
// stops mid-entry finds that entry again — at least once, never skipped.

import { isRecord } from './isRecord.ts'
import { LOG_PAGE } from './LOG_PAGE.ts'
import { abortSignal, appStopSignal } from './reactive/abortSignal.ts'
import { isThenable } from './reactive/isThenable.ts'
import { refuse } from './refuse.ts'
import type { RpcSource } from './rpc.ts'
import { RPC_SOURCE } from './RPC_SOURCE.ts'
import { runSchema, type Schema, type StandardSchemaV1 } from './Schema.ts'
import { SOURCE_MEMBERS } from './SOURCE_MEMBERS.ts'

/** One entry of a ledger: its number in order from 1, when it was appended, and what it holds. */
export type Logged<Entry> = { seq: number; at: number; entry: Entry }

/** What a ledger's read is handed by `rpc`: a position or a cursor, and whether it follows (58.19). */
export type LedgerRead = {
    from?: number | undefined
    cursor?: string | undefined
    live?: boolean | undefined
}

// 16.123 — THE LEDGER FACE'S ARGS, typed for the text a query carries: the document is what 19.7
// coerces `?from=5&live=false` by, and `validate` refuses what would not coerce. Written out rather
// than `jsonSchema(…)`, which would bring `validateJson` into every page a ledger reaches (19.13).
const LEDGER_READ_DOCUMENT = {
    type: 'object',
    properties: {
        from: { type: 'integer' },
        cursor: { type: 'string' },
        live: { type: 'boolean' },
    },
}
const LEDGER_READ: StandardSchemaV1<LedgerRead | undefined> & {
    '~standard': { jsonSchema: { input: () => unknown } }
} = {
    '~standard': {
        version: 1,
        vendor: 'abide',
        validate: (value) => {
            if (value === undefined) return { value }
            if (!isRecord(value))
                return {
                    issues: [
                        {
                            message:
                                "a ledger's read is from a position or a cursor",
                            path: [],
                        },
                    ],
                }
            const issues: { message: string; path: string[] }[] = []
            const { from, cursor, live } = value
            if (
                from !== undefined &&
                !(Number.isInteger(from) && (from as number) >= 0)
            )
                issues.push({
                    message: 'a position is a whole number from 0',
                    path: ['from'],
                })
            if (cursor !== undefined && typeof cursor !== 'string')
                issues.push({ message: 'a cursor is a name', path: ['cursor'] })
            if (live !== undefined && typeof live !== 'boolean')
                issues.push({
                    message: '`live` is true or false',
                    path: ['live'],
                })
            if (issues.length > 0) return { issues }
            // 58.20 — A CALLER'S `signal` IS THE CALL'S: one named in what was sent is no signal.
            const { signal: _, ...read } = value
            return { value: read as LedgerRead }
        },
        jsonSchema: { input: () => LEDGER_READ_DOCUMENT },
    },
}

/** Where a ledger's entries and its cursors are kept: a `store` with an append face (58.9). */
export type LogStore = {
    append: (
        entry: unknown,
        key: string | undefined,
        at: number,
    ) => number | Promise<number>
    since: (seq: number) => Logged<unknown>[] | Promise<Logged<unknown>[]>
    last: () => number | Promise<number>
    position: (cursor: string, seq?: number) => number | Promise<number>
    trim: (through: number) => void | Promise<void>
    watch?: ((changed: () => void) => () => void) | undefined
    // 58.18 — a read waiting past the last entry, held until the release it answers is called; 58.21 —
    // and woken by `wake` where the store can no longer be read.
    hold?: ((wake: () => void) => () => void) | undefined
    // 58.17 — which log the store answers from, where it can be another's: a file reopened as another.
    origin?: (() => string | Promise<string>) | undefined
    // 18.46 — an append made only where `expected` is still the last number, answering the new one,
    // or `undefined` where another writer appended first.
    appendAt: (
        entry: unknown,
        expected: number,
        at: number,
    ) => number | undefined | Promise<number | undefined>
}

/** What `ledger` takes. */
export type LedgerOptions<Entry> = {
    /** 58.9 — where its entries and its cursors are kept: `store.database`, `store.indexedDB` or `store.redis`, one record per entry. In memory by default. */
    store?: LogStore | undefined
    /** 58.10 — how many of the latest entries are kept: an append lets go of every entry before them. At least `1`; every entry by default. */
    retain?: number | undefined
    /** 58.14 — the milliseconds an entry is kept after it was appended; a read never hands on one let go. Kept for good by default. */
    ttl?: number | undefined
    /** 58.3 — checks each entry appended: one it refuses is kept nowhere, and `append` rejects. */
    schema?: Schema<Entry> | undefined
}

/** A ledger: called, a read in order from a position or a named cursor; appended to, and written to. */
export type Ledger<Entry> = ((
    from?:
        | number
        | {
              from?: number | undefined
              live?: boolean | undefined
              signal?: AbortSignal | undefined
          }
        | {
              cursor: string
              live?: boolean | undefined
              signal?: AbortSignal | undefined
          },
) => ReadableStream<Logged<Entry>>) & {
    append: (
        entry: Entry,
        options?: { key?: string | undefined },
    ) => Promise<number>
    readonly writable: WritableStream<Entry>
}

/** 58.15 — what errors a read that entries `from` to `through` were let go before it reached. */
function entriesLetGo(from: number, through: number): unknown {
    return refuse(
        410,
        `a ledger let entries ${from} to ${through} go before this read reached them. RULEBOOK 58.15.`,
    )
}

/** 58.17 — what errors a read whose store answers from another log than the one it began on. */
export function anotherLog(): unknown {
    return refuse(
        410,
        `a ledger's store answers from another log than this read began on; read it again. RULEBOOK 58.17.`,
    )
}

/** Entries appended and read in order, kept in `store`, or in memory where none is given (58). */
export function ledger<Entry>(options?: LedgerOptions<Entry>): Ledger<Entry> {
    const log = options?.store ?? memoryLog()
    const retain = options?.retain
    // 58.11 — at construction: a ledger keeping nothing would lose the number it counts from.
    if (retain !== undefined && !(retain >= 1))
        throw new RangeError(
            `abide: a ledger retains at least one entry. RULEBOOK 58.11.`,
        )
    const ttl = options?.ttl
    const schema = options?.schema as Schema<unknown> | undefined
    // 58.14 — when the oldest entry kept was appended, where a scan has found it: no scan is made
    // while it is inside `ttl`, so an append into a ledger whose oldest entry is fresh reads nothing.
    let oldestAt: number | undefined
    const expire = async (): Promise<void> => {
        if (ttl === undefined) return
        const cutoff = Date.now() - ttl
        if (oldestAt !== undefined && oldestAt >= cutoff) return
        let through = 0
        // Nothing kept is nothing older than this scan: what another process appends after it is
        // younger, so the next scan is due one `ttl` on, and finds it.
        let oldest = Date.now()
        for (;;) {
            const page = await log.since(through)
            if (page.length === 0) break
            let kept: Logged<unknown> | undefined
            for (const entry of page) {
                if (entry.at >= cutoff) {
                    kept = entry
                    break
                }
                through = entry.seq
            }
            if (kept !== undefined) {
                oldest = kept.at
                break
            }
        }
        if (through > 0) await log.trim(through)
        oldestAt = oldest
    }
    // Readers waiting on an entry past the last: woken by the next append in this process.
    const waiting = new Set<() => void>()
    const wakeAll = (): void => {
        for (const wake of [...waiting]) wake()
    }
    // 58.8 — the last number the store holds, asked for by the first append rather than at
    // construction.
    let known: number | Promise<number> | undefined
    const lastNumber = (): number | Promise<number> => {
        if (known !== undefined) return known
        const asked = log.last()
        known = asked
        // A LANDED NUMBER IS WHAT IS KEPT: a promise that rejected, held here, would be every later
        // append's failure, its entry already kept.
        if (isThenable(asked))
            asked.then(
                (last) => {
                    if (known === asked) known = last
                },
                () => {
                    if (known === asked) known = undefined
                },
            )
        return asked
    }
    // 58.12 — an append another document or process made, heard where the store reports one.
    log.watch?.(() => {
        const asked = log.last()
        // A NUMBER AT ONCE, AND THE WAKE A TURN LATER: a commit can land between a read's `since` and its
        // wait, and a wake made in the commit's own turn finds nobody waiting and is never made again.
        if (!isThenable(asked)) known = asked
        // 58.21 — where the store would not say, the waiting reads are woken to meet its error themselves.
        void Promise.resolve(asked).then((last) => {
            known = last
            wakeAll()
        }, wakeAll)
    })

    const append = async (
        entry: Entry,
        given?: { key?: string | undefined },
    ): Promise<number> => {
        // 58.3 — a gate that refuses is the append's failure: nothing is kept.
        let value: unknown = entry
        if (schema !== undefined) {
            const checked = runSchema(schema, entry)
            if (checked.issues !== null)
                throw new TypeError(
                    'abide: a ledger refused an entry its schema does not accept. RULEBOOK 58.3.',
                )
            value = checked.value
        }
        // Ahead of the append, so a store that would not say keeps nothing.
        const asked = lastNumber()
        const before = isThenable(asked) ? await asked : asked
        const seq = await log.append(value, given?.key, Date.now())
        if (seq > (typeof known === 'number' ? known : before)) {
            known = seq
            // 58.10 — the oldest entries past `retain` go as the next is kept.
            if (retain !== undefined && seq > retain)
                await log.trim(seq - retain)
            await expire()
            wakeAll()
        }
        return seq
    }

    const read = (
        from?: Parameters<Ledger<Entry>>[0],
    ): ReadableStream<Logged<Entry>> => {
        const cursor =
            typeof from === 'object' && 'cursor' in from
                ? from.cursor
                : undefined
        let position: number | undefined =
            typeof from === 'number'
                ? from
                : cursor === undefined
                  ? ((typeof from === 'object' && 'from' in from
                        ? from.from
                        : undefined) ?? 0)
                  : undefined
        // 58.19 — a read that is not live ends at the last entry held as it is first pulled.
        const live = typeof from !== 'object' || from.live !== false
        // 58.20 — A SIGNAL HANDED IN ENDS THE READ WHEREVER IT STANDS; the one the read was called under
        // ends only its wait, so a request draining under the app's stop still reads what is kept. The
        // app's own stop ends neither: 58.18 keeps such a read waiting through it.
        const handed = typeof from === 'object' ? from.signal : undefined
        const ambient = abortSignal()
        const told =
            handed ?? (ambient === appStopSignal() ? undefined : ambient)
        let end: number | undefined
        let delivered: number | undefined
        let origin: string | undefined
        let buffered: Logged<unknown>[] = []
        let cancelled = false
        let wake: (() => void) | undefined
        return new ReadableStream<Logged<Entry>>(
            {
                pull: async (controller) => {
                    // 58.6 — the reader asking for the next is done with the last.
                    if (cursor !== undefined && delivered !== undefined)
                        await log.position(cursor, delivered)
                    if (position === undefined)
                        position = await log.position(cursor as string)
                    if (!live) end ??= await log.last()
                    for (;;) {
                        if (cancelled) return
                        if (handed?.aborted === true) {
                            controller.error(handed.reason)
                            return
                        }
                        if (end !== undefined && position >= end) {
                            controller.close()
                            return
                        }
                        if (buffered.length === 0) {
                            await expire()
                            // 58.17 — a position counts in one log; another's numbers say nothing of it.
                            if (log.origin !== undefined) {
                                const now = await log.origin()
                                if (origin !== undefined && now !== origin) {
                                    controller.error(anotherLog())
                                    return
                                }
                                origin = now
                            }
                            buffered = await log.since(position)
                            // 58.15 — nothing kept past the position, though the log numbers past it.
                            if (buffered.length === 0 && position > 0) {
                                const last = await lastNumber()
                                // An entry kept after `since` read is not one let go: read again.
                                if (last > position)
                                    buffered = await log.since(position)
                                if (last > position && buffered.length === 0) {
                                    controller.error(
                                        entriesLetGo(position + 1, last),
                                    )
                                    return
                                }
                            }
                        }
                        const next = buffered.shift()
                        if (next !== undefined) {
                            // 58.15 — numbers have no gap (58.2), so a jump is entries let go: said,
                            // not stepped over. A read from 0 starts at the oldest kept, whatever it is.
                            if (position > 0 && next.seq > position + 1) {
                                controller.error(
                                    entriesLetGo(position + 1, next.seq - 1),
                                )
                                return
                            }
                            if (end !== undefined && next.seq > end) {
                                controller.close()
                                return
                            }
                            position = next.seq
                            delivered = next.seq
                            controller.enqueue(next as Logged<Entry>)
                            return
                        }
                        // 58.19 — every entry it would have handed on was let go.
                        if (end !== undefined) {
                            controller.close()
                            return
                        }
                        // 58.5 — past the last entry the read waits for the next rather than ending.
                        if (told?.aborted === true) {
                            controller.error(told.reason)
                            return
                        }
                        // Cancelled while it read: nothing would release the hold.
                        if (cancelled) return
                        await new Promise<void>((woke) => {
                            let release: (() => void) | undefined
                            const woken = (): void => {
                                if (!waiting.delete(woken)) return
                                told?.removeEventListener('abort', woken)
                                release?.()
                                woke()
                            }
                            wake = woken
                            waiting.add(woken)
                            release = log.hold?.(woken)
                            told?.addEventListener('abort', woken)
                        })
                    }
                },
                cancel: () => {
                    cancelled = true
                    if (wake !== undefined) wake()
                },
            },
            { highWaterMark: 0 },
        )
    }

    let writable: WritableStream<Entry> | undefined
    // 16.117 — read by `rpc`: its `GET` a read from a position or a cursor, typed by 16.123's gate,
    // and its `append` by `POST`.
    const source = (): RpcSource => ({
        read: async function* (from?: LedgerRead): AsyncGenerator<unknown> {
            yield* read(
                from?.cursor !== undefined
                    ? { cursor: from.cursor, live: from.live }
                    : { from: from?.from, live: from?.live },
            ) as unknown as AsyncIterable<unknown>
        },
        ...SOURCE_MEMBERS.ledger,
        write: () => append as (...given: unknown[]) => unknown,
        follow: () => {},
        look: () => {},
        global: true,
        args: LEDGER_READ,
        columns: undefined,
        positions: {
            standing: async () => ({
                log: (await log.origin?.()) ?? 'log',
                last: await log.last(),
            }),
            of: (chunk) => (chunk as Logged<unknown>).seq,
        },
    })
    return Object.defineProperties(read, {
        [RPC_SOURCE]: { value: source },
        append: { value: append },
        writable: {
            get: () => {
                writable ??= new WritableStream<Entry>({
                    write: async (entry) => {
                        await append(entry)
                    },
                })
                return writable
            },
        },
    }) as Ledger<Entry>
}

/**
 * A `LogStore` in memory: the entries in an array, the cursors in a map.
 *
 * 58.10 — A TRIM MOVES AN OFFSET rather than shifting the array, and the array is cut only once
 * the entries let go outnumber the ones kept: a `retain` that dropped one entry per append by
 * splicing copied the whole log on every write.
 */
function memoryLog(): LogStore {
    let entries: Logged<unknown>[] = []
    // The key each entry was appended under, beside it, so a trim forgets its keys (58.4).
    let keys: (string | undefined)[] = []
    // Where in `entries` the first entry still kept sits, and that entry's number.
    let offset = 0
    let first = 1
    let last = 0
    const keyed = new Map<string, number>()
    // 58.17 — another process's, or another ledger's, counts from 1 too.
    const origin = crypto.randomUUID()
    const cursors = new Map<string, number>()
    const append = (entry: unknown, key: string | undefined, at: number) => {
        if (key !== undefined) {
            const seen = keyed.get(key)
            if (seen !== undefined) return seen
        }
        last += 1
        entries.push({ seq: last, at, entry })
        keys.push(key)
        if (key !== undefined) keyed.set(key, last)
        return last
    }
    return {
        append,
        appendAt: (entry, expected, at) =>
            expected === last ? append(entry, undefined, at) : undefined,
        since: (seq) => {
            const from = offset + Math.max(0, seq + 1 - first)
            return entries.slice(from, from + LOG_PAGE)
        },
        last: () => last,
        origin: () => origin,
        position: (cursor, seq) => {
            if (seq !== undefined) cursors.set(cursor, seq)
            return cursors.get(cursor) ?? 0
        },
        trim: (through) => {
            const drop = Math.min(through + 1 - first, entries.length - offset)
            if (drop <= 0) return
            for (let index = offset; index < offset + drop; index += 1) {
                const key = keys[index]
                if (key !== undefined) keyed.delete(key)
            }
            offset += drop
            first += drop
            if (offset * 2 > entries.length) {
                entries = entries.slice(offset)
                keys = keys.slice(offset)
                offset = 0
            }
        },
    }
}

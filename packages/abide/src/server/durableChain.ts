// 18.42-18.47 — A SERVED VALUE'S CHANGES, KEPT IN ITS STORE'S LOG. Where a memo's entry is kept in a
// store with an append face (`store.database`, `store.redis`), its version is the number of a record of
// that log, and each change is a record: the JSON Patch it wrote, or a snapshot of the value. A
// restarted process opens the entry on the log, keeps its version where the value agrees, and sends a
// follower the records past the version it names; a process sharing the store hears another's records
// and applies them, so its followers are sent them too.
//
// A VERSION IS MINTED INSIDE A FRAME'S BUILD, so it is never waited for: this process names a change
// by the number after the last it knows, keeps the record in memory — which is what a follower is
// answered from — and writes it to the log behind, each append made only where that number is still
// free (18.46). Where another process took it first, its records are the log's, this process's
// unwritten changes are applied over them and written as one snapshot, and the numbers it had named
// are never answered with a patch again (18.47). A sync log (`store.database`) runs the same path, its
// answers just arriving at once.

import { applyPatch, rooted } from '#shared/applyPatch.ts'
import type { Logged, LogStore } from '#shared/ledger.ts'
import { appStopped, appStopSignal } from '#shared/reactive/abortSignal.ts'
import { deepEqual } from '#shared/reactive/deepEqual.ts'
import { isThenable } from '#shared/reactive/isThenable.ts'
import { holdLog } from '#shared/reactive/patchLog.ts'
import { produceInto } from '#shared/reactive/producer.ts'
import { type Reactive, unwatchStore } from '#shared/reactive/Reactive.ts'
import { unowned } from '#shared/reactive/watch.ts'

import {
    type ChainRecord,
    type Kept,
    WINDOW,
    writesFrom,
    type WritesSince,
} from './patchChain.ts'

// A log's records are numbered one after another, so each was written over the number before it.
// `WINDOW` is also how many records past the last snapshot before another is written (18.44).

// 18.45 — how often a log is asked whether another process appended to it, and how long a log that failed is left before it is written to again.
const HEAR_EVERY = 1_000

/**
 * `then` over what `asked` answers, which may be a promise, run at once where it is not. A store that
 * throws as it is asked — `SQLITE_BUSY`, a closed database — failed as one that rejects did; `then` is
 * outside the `try`, so a throw of its own is not taken for the store's.
 */
function settle<Value>(
    asked: () => Value | Promise<Value>,
    then: (settled: Value) => void,
    failed: () => void,
): void {
    let value: Value | Promise<Value>
    try {
        value = asked()
    } catch {
        failed()
        return
    }
    if (!isThenable(value)) {
        then(value as Value)
        return
    }
    ;(value as Promise<Value>).then(then, failed)
}

/** Every record of `log` past `from`, read page by page. */
function readFrom(
    log: LogStore,
    from: number,
    into: Kept[],
    then: (records: Kept[]) => void,
    failed: () => void,
): void {
    settle(
        () => log.since(from),
        (page: Logged<unknown>[]) => {
            if (page.length === 0) {
                then(into)
                return
            }
            for (const { seq, entry } of page)
                into.push({ seq, from: seq - 1, record: entry as ChainRecord })
            readFrom(
                log,
                (page[page.length - 1] as Logged<unknown>).seq,
                into,
                then,
                failed,
            )
        },
        failed,
    )
}

/** The log a value's store keeps, where it has an append face. */
function logOf(store: unknown): LogStore | undefined {
    const face = store as Partial<LogStore> | null | undefined
    return typeof face?.appendAt === 'function' &&
        typeof face.since === 'function' &&
        typeof face.last === 'function'
        ? (face as LogStore)
        : undefined
}

/** `ops` applied to `value`, answering what it becomes. */
function applied(value: unknown, record: ChainRecord): unknown {
    if (record.snapshot !== undefined) return structuredClone(record.snapshot)
    const holder = { value }
    applyPatch(holder, rooted(record.ops ?? []))
    return holder.value
}

export class DurableChain {
    log: LogStore
    value: Reactive<unknown>
    stamp: (chain: DurableChain, fresh: boolean) => void
    // Whether the log has been read, before which the value is versioned as any other (18.7).
    opened: boolean
    // The version this process stands at, a number it has named whether or not the log holds it yet.
    last: number
    // The last number the log is known to hold, and the value as it stood there.
    confirmed: number
    base: unknown
    // Records past the last snapshot, so a snapshot is written every `WINDOW`.
    sinceSnapshot: number
    // The records a follower is answered from, oldest first, the last `pending` of them not yet written.
    records: Kept[]
    pending: Kept[]
    // An append or a read in flight, after which the next is made, and whether the log was heard to
    // move meanwhile, so it is read once that is done.
    busy: boolean
    missed: boolean
    // 18.47 — numbers this process named that another process's records took.
    abandoned: Set<number>
    // A record another process appended, being applied: its number is the version it lands at.
    incoming: number | undefined
    // 47.10 — the app's stop signal as this was last used. A stop renews it once the database is closed, so
    // one that is another's says nothing has used this since, and to ask its log would open that again.
    used: AbortSignal
    /** Whether a retry is armed. */
    waiting: boolean

    constructor(
        log: LogStore,
        value: Reactive<unknown>,
        stamp: (chain: DurableChain, fresh: boolean) => void,
    ) {
        this.log = log
        this.value = value
        this.stamp = stamp
        this.opened = false
        this.last = 0
        this.confirmed = 0
        this.base = undefined
        this.sinceSnapshot = 0
        this.records = []
        this.pending = []
        this.busy = false
        this.missed = false
        this.abandoned = new Set()
        this.incoming = undefined
        this.used = appStopSignal()
        this.waiting = false
    }

    /** Used by the app standing now, whose log its clocks may ask until that app stops. */
    use(): void {
        this.used = appStopSignal()
    }

    /** Whether the app that last used this is still standing. */
    standing(): boolean {
        if (!appStopped()) return true
        return !this.used.aborted && this.used === appStopSignal()
    }

    /** Names `record` by the number after the last, keeps it, and writes it behind (18.46). */
    append(record: ChainRecord, held: unknown): number {
        this.use()
        this.name(record)
        if (this.sinceSnapshot >= WINDOW)
            this.name({ snapshot: structuredClone(held) })
        this.write()
        return this.last
    }

    name(record: ChainRecord): void {
        this.last += 1
        const kept = { seq: this.last, from: this.last - 1, record }
        this.keep(kept)
        this.pending.push(kept)
    }

    keep(kept: Kept): void {
        this.records.push(kept)
        this.sinceSnapshot =
            kept.record.snapshot !== undefined ? 0 : this.sinceSnapshot + 1
        // 18.44 — what the log keeps is what is kept here: at each snapshot, what is behind its window
        // is let go, cut once per window rather than per record.
        if (kept.record.snapshot === undefined) return
        let cut = 0
        while (
            cut < this.records.length &&
            (this.records[cut] as Kept).seq <= kept.seq - WINDOW * 2
        )
            cut += 1
        if (cut === 0) return
        this.records.splice(0, cut)
        for (const seq of this.abandoned)
            if (seq <= kept.seq - WINDOW * 2) this.abandoned.delete(seq)
    }

    /** The next unwritten record appended where its number is still free, in order. */
    write(): void {
        if (this.busy || !this.opened) return
        const next = this.pending[0]
        if (next === undefined) return
        this.busy = true
        settle(
            () => this.log.appendAt(next.record, this.confirmed, Date.now()),
            (landed) => {
                if (landed === undefined) {
                    this.reconcile()
                    return
                }
                this.pending.shift()
                this.confirm(next)
                if (next.record.snapshot !== undefined && next.seq > WINDOW * 2)
                    // What a trim that failed left is let go by the next one.
                    settle(
                        () => this.log.trim(next.seq - WINDOW * 2),
                        () => {},
                        () => {},
                    )
                this.idle()
            },
            () => this.retry(),
        )
    }

    /** What waited on the append or read just done: the next record, or the log heard meanwhile. */
    idle(): void {
        this.busy = false
        if (this.pending.length > 0) this.write()
        else if (this.missed) this.hear()
    }

    confirm(kept: Kept): void {
        this.base = applied(this.base, kept.record)
        this.confirmed = kept.seq
    }

    retry(): void {
        this.busy = false
        // One wait however many ask for it: the log's clock writes what is pending too.
        if (this.waiting) return
        this.waiting = true
        setTimeout(() => {
            this.waiting = false
            if (this.standing()) this.write()
        }, HEAR_EVERY).unref()
    }

    /**
     * 18.47 — ANOTHER PROCESS APPENDED FIRST: its records are applied to the value as the log left it,
     * this process's unwritten changes over them, and the result written as one snapshot at the number
     * after theirs, which is the version this process stands at from there.
     */
    reconcile(): void {
        readFrom(
            this.log,
            this.confirmed,
            [],
            (theirs) => {
                const ours = this.pending
                this.pending = []
                this.records.length -= ours.length
                for (const kept of ours) this.abandoned.add(kept.seq)
                for (const kept of theirs) {
                    this.keep(kept)
                    this.confirm(kept)
                }
                let merged = structuredClone(this.base)
                for (const { record } of ours)
                    try {
                        merged = applied(merged, record)
                    } catch {
                        // An op whose path their records took away is theirs to have decided.
                    }
                this.last = this.confirmed
                this.name({ snapshot: structuredClone(merged) })
                this.land(this.last, merged)
                this.idle()
            },
            () => this.retry(),
        )
    }

    /** `value` set as a production standing at `seq`, its followers sent the change (18.41). */
    land(seq: number, value: unknown): void {
        this.incoming = seq
        produceInto(this.value, structuredClone(value))
        this.stamp(this, false)
        this.incoming = undefined
    }

    /** 18.45 — another process's records, applied in order where this one has nothing unwritten. */
    hear(): void {
        if (this.busy || !this.opened || this.pending.length > 0) {
            this.missed = true
            return
        }
        this.missed = false
        this.busy = true
        readFrom(
            this.log,
            this.confirmed,
            [],
            (heard) => {
                // A change made here meanwhile is written first, and meets these as a conflict.
                if (this.pending.length === 0)
                    for (const kept of heard) {
                        this.keep(kept)
                        this.confirm(kept)
                        this.last = kept.seq
                        this.land(kept.seq, this.base)
                    }
                this.idle()
            },
            // What was named while it read is written then; the next look hears again.
            () => this.retry(),
        )
    }

    /** The patches past `since`, or `undefined` where the log no longer holds them (18.43, 18.47). */
    since(since: number): WritesSince | undefined {
        this.use()
        if (!this.opened || since > this.last || this.abandoned.has(since))
            return undefined
        if (since === this.last) return { ops: [], replaced: false }
        return writesFrom(this.records, since)
    }

    /**
     * 18.42 — OPENED ON WHAT THE LOG HOLDS: the last snapshot and the records after it are the value as
     * its last process left it. Where the value held agrees, the version stands at the log's last
     * record, so a follower reconnecting after a restart is sent only what it missed; where it does
     * not, the value held is written as a snapshot and is the version from there.
     */
    open(records: Kept[]): void {
        let rebuilt: unknown
        for (const kept of records) {
            if (kept.record.snapshot !== undefined || rebuilt !== undefined)
                rebuilt = applied(rebuilt, kept.record)
            this.keep(kept)
            this.confirmed = kept.seq
        }
        this.base = rebuilt
        this.last = this.confirmed
        this.opened = true
        const held = this.value.peek()
        if (rebuilt === undefined || !deepEqual(rebuilt, held)) {
            this.name({ snapshot: structuredClone(held) })
            this.write()
        }
    }
}

/**
 * Hears `held`'s log from here on. HELD WEAKLY: an entry let go (its `ttl`, an eviction) stops being
 * asked, its clock and its place in the store's watch with it. A function of its own, because a closure
 * keeps the whole scope it was made in, and `chainOf`'s holds the chain.
 */
function hearing(log: LogStore, held: WeakRef<DurableChain>): void {
    const stop = log.watch?.(() => {
        const chain = held.deref()
        if (chain?.standing()) chain.hear()
    })
    const clock = setInterval(() => {
        const chain = held.deref()
        if (chain === undefined) {
            clearInterval(clock)
            stop?.()
            return
        }
        if (!chain.standing()) return
        // What a stop left unwritten is written once the value is used again.
        if (chain.pending.length === 0) chain.hear()
        else if (!chain.waiting) chain.write()
    }, HEAR_EVERY)
    clock.unref()
}

const CHAINS = new WeakMap<object, DurableChain | null>()

/**
 * The durable chain of the value `cell` serves, opened on its log the first time it is asked for, or
 * `null` where its store keeps no log. A log read asynchronously leaves the chain unopened until it
 * answers, its value versioned as any other until then and `stamp` told `fresh` once it is.
 */
export function chainOf(
    cell: object,
    value: Reactive<unknown>,
    store: unknown,
    stamp: (chain: DurableChain, fresh: boolean) => void,
): DurableChain | null {
    const known = CHAINS.get(cell)
    if (known !== undefined) {
        known?.use()
        return known
    }
    const log = logOf(store)
    if (log === undefined) {
        CHAINS.set(cell, null)
        return null
    }
    const chain = new DurableChain(log, value, stamp)
    CHAINS.set(cell, chain)
    // 18.11 — a patch's writes are kept as data from here on, so each is a record of its own.
    holdLog(cell, () => undefined)
    let waited = false
    readFrom(
        log,
        0,
        [],
        (records) => {
            chain.open(records)
            if (waited) stamp(chain, true)
            // 18.45 — ANOTHER PROCESS'S RECORDS ARE HOW ITS CHANGES ARRIVE, so the value no longer
            // re-reads its store when told it moved (8.20): a re-read racing the log lands the value
            // as it stood before a record, and the change that undoes is a record of its own.
            unwatchStore(value)
            // Heard through the store's watch where it pushes one, and by asking the log what follows
            // once a `HEAR_EVERY` whether or not it does: a keyspace notification is sent once, to
            // whoever is subscribed, so one lost while subscribing or reconnecting is never resent.
            hearing(log, new WeakRef(chain))
            // 18.42 — EVERY CHANGE IS A RECORD from here on, followed or not, so a restart opens on all of it.
            // UNOWNED: a request is often what first asks, and the watch outlives it.
            unowned(() =>
                value.watch(() => {
                    stamp(chain, false)
                }),
            )
        },
        // A log that cannot be read is asked again on the next look.
        () => CHAINS.delete(cell),
    )
    waited = true
    return chain
}

// 38.198 — `settled` from `@abide/abide/test`: what a test awaits after it clicks, in place of a
// `Bun.sleep` long enough on the machine it was written on. The loads it waits on are the ones the
// core keeps once this entry has loaded (`keepLoads`, 38.200).

import { pendingWork } from '#shared/reactive/producer.ts'
import { flushSync } from '#shared/reactive/Reactive.ts'

const DEFAULT_TIMEOUT_MILLISECONDS = 2_000

// 38.199 — one millisecond waited by `Atomics.waitAsync`, which JSC times itself: bun:test's fake
// timers stop `setTimeout` and freeze every clock, the one captured at load among them, and leave this.
const NEVER_NOTIFIED = new Int32Array(new SharedArrayBuffer(4))
const oneMillisecond = () => Atomics.waitAsync(NEVER_NOTIFIED, 0, 0, 1).value

/**
 * Resolves once no value is loading and no effect is pending, running every effect that wakes on
 * the way; throws naming what is still pending where `timeout` passes first.
 */
export async function settled(options?: {
    /** The milliseconds to wait before throwing what is still pending. 2000 by default. */
    timeout?: number | undefined
}): Promise<void> {
    const timeout = options?.timeout ?? DEFAULT_TIMEOUT_MILLISECONDS
    const started = performance.now()
    // 38.199 — each wait is at least a millisecond, so their count is time passed where the clock
    // stands still.
    let waits = 0
    for (;;) {
        flushSync()
        // A task, not a microtask: an in-process call answers over turns of the event loop, and a
        // click's handler may start its load only after one.
        await oneMillisecond()
        waits += 1
        flushSync()
        const pending = pendingWork()
        if (pending.loading.length === 0 && pending.effects === 0) return
        if (Math.max(performance.now() - started, waits) < timeout) continue
        const named: string[] = []
        if (pending.loading.length > 0)
            named.push(
                `${pending.loading.length} still loading (${pending.loading.join(', ')})`,
            )
        if (pending.effects > 0)
            named.push(`${pending.effects} effects pending`)
        throw new Error(
            `abide: settled() waited ${timeout} ms and ${named.join(' and ')}. RULEBOOK 38.199.`,
        )
    }
}

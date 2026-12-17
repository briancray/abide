// WHERE THIS RUNS, probed once and the same way by every lane.
//
// PROBED BY THE MEMBER the clock reads, so the answer is the capability the lanes rely on rather
// than the name of a global anything could define.

const UNDER_BUN =
    typeof (globalThis as { Bun?: { nanoseconds?: unknown } | undefined }).Bun
        ?.nanoseconds === 'function'

// `bun run test` is `--parallel`, and bun marks a worker process with this. Read by the member, so a
// browser — which has no `process` — answers `undefined`.
const PARALLEL_WORKER = (
    globalThis as {
        process?: { env: Record<string, string | undefined> } | undefined
    }
).process?.env?.BUN_TEST_WORKER_ID

/** The `--parallel` worker this runs in, or `undefined` outside one. */
export function parallelWorker(): string | undefined {
    return PARALLEL_WORKER
}

/** Whether this is bun, rather than a browser. */
export function underBun(): boolean {
    return UNDER_BUN
}

/**
 * `'dom'` where a DOM is present under bun, which makes it an emulator's, and `null` anywhere else.
 *
 * What a lane hands `batch` as `emulated` for an op that touches the DOM (43.22).
 */
export function emulatedDom(): 'dom' | null {
    return UNDER_BUN && typeof document !== 'undefined' ? 'dom' : null
}

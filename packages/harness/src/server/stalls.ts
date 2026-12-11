// HOW LONG THE EVENT LOOP RAN NOTHING ELSE while an op ran, and which of the op's own
// `performance.measure` spans each long stretch fell in. A server that answers no request
// for two minutes still answers every test about it correctly, so the stretch is the number.
//
// A PROBE ON A REAL TIMER, re-armed each time it runs: the gap between two runs is a stretch
// in which nothing ran but whatever held the thread. A 1 ms timer rather than `setImmediate`,
// which keeps an idle loop spinning, so the probe costs nothing while the op waits on I/O.
// The stretch between the last probe and the op settling is closed at the settle, or a body
// that never yields would report no stall at all.

import { THRESHOLDS } from '../report/THRESHOLDS.ts'

const PROBE_MILLISECONDS = 1
const FRAME_MILLISECONDS = THRESHOLDS.frame / 1e6

// `bun run test` is `--parallel`, and bun marks a worker process with this.
const WORKER_ID = process.env.BUN_TEST_WORKER_ID

/** One stretch of a frame or more in which the event loop ran no other task. */
type Stall = {
    /** Nanoseconds after the body was called that the stretch began. */
    startedAt: number
    /** How long the stretch lasted. */
    nanoseconds: number
    /** Each `performance.measure` the body recorded that overlaps the stretch, by name. */
    during: string[]
}

/** Where `body`'s event loop stood still, and how long each span it measured took. */
export type Stalls = {
    /** From the call to the settle. */
    nanoseconds: number
    /** The longest stretch in which the event loop ran no other task. */
    longest: number
    /** Every stretch of a frame or more, in order. */
    stalls: Stall[]
    /** Each `performance.measure` the body recorded, summed by name, in nanoseconds. */
    spans: Record<string, number>
}

/**
 * Runs `body` once and reports where the event loop stood still until it settled.
 *
 * Name the phases with `performance.measure`. Throws in a parallel worker (43.57).
 */
export async function stalls(body: () => unknown): Promise<Stalls> {
    if (WORKER_ID !== undefined)
        throw new Error(
            `stalls() ran in parallel worker ${WORKER_ID}. Eight workers competing for cores stretch every gap; run it under \`bun run test:serial\` or \`bun run bench\`.`,
        )
    const calledAt = performance.now()
    const gaps: { from: number; to: number }[] = []
    let longest = 0
    let lastRan = calledAt
    let settled = false
    const close = (now: number): void => {
        const gap = now - lastRan
        if (gap > longest) longest = gap
        if (gap >= FRAME_MILLISECONDS) gaps.push({ from: lastRan, to: now })
        lastRan = now
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    const probe = (): void => {
        if (settled) return
        close(performance.now())
        timer = setTimeout(probe, PROBE_MILLISECONDS)
    }
    timer = setTimeout(probe, PROBE_MILLISECONDS)
    try {
        await body()
    } finally {
        settled = true
        clearTimeout(timer)
    }
    const settledAt = performance.now()
    close(settledAt)

    const measured: PerformanceEntry[] = []
    for (const entry of performance.getEntriesByType('measure'))
        if (
            entry.startTime >= calledAt &&
            entry.startTime + entry.duration <= settledAt
        )
            measured.push(entry)
    const spans: Record<string, number> = {}
    for (const entry of measured)
        spans[entry.name] = (spans[entry.name] ?? 0) + entry.duration * 1e6
    const found: Stall[] = []
    for (const gap of gaps) {
        const during: string[] = []
        for (const entry of measured)
            if (
                entry.startTime < gap.to &&
                entry.startTime + entry.duration > gap.from &&
                !during.includes(entry.name)
            )
                during.push(entry.name)
        found.push({
            startedAt: (gap.from - calledAt) * 1e6,
            nanoseconds: (gap.to - gap.from) * 1e6,
            during,
        })
    }
    return {
        nanoseconds: (settledAt - calledAt) * 1e6,
        longest: longest * 1e6,
        stalls: found,
        spans,
    }
}

// 18.33, 46.8, 57.10 — EVERY RETRY IS TIMED BY ONE RULE: the browser's `RetryTimer` (the outbox and the
// socket mux) and a `pipe`'s steps wait what `retryWait` says — the floor doubled per retry, and never
// sooner than a `Retry-After`. Neither test waits: each timer is recorded. The step is a
// `fetchAndHandle`, which asks once (54.7), so every wait recorded is the pipe's.

import { afterAll, afterEach, expect, spyOn, test } from 'bun:test'

import { fetchAndHandle } from '#server'
import { pipe } from '#shared/pipe.ts'
import { type Backoff, retryWait } from '#shared/retryWait.ts'
import { RetryTimer } from '#ui/RetryTimer.ts'

/** `url` asked through a `pipe` of one `fetchAndHandle` step, retried as `options` say, its refusal let go. */
function piped(
    url: string,
    options: { retries: number; backoff?: Backoff },
): Promise<unknown> {
    return pipe(
        [
            (asked: string, { signal }: { signal: AbortSignal }) =>
                fetchAndHandle(asked, { signal }),
        ],
        options,
    )(url).catch((refusal: unknown) => refusal)
}

const service = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
        const { pathname } = new URL(request.url)
        if (pathname === '/soon')
            return new Response('later', {
                status: 429,
                headers: { 'retry-after': '0' },
            })
        return new Response('busy', { status: 503 })
    },
})
afterAll(() => service.stop(true))

const spies: { mockRestore(): void }[] = []
afterEach(() => {
    for (const spy of spies.splice(0)) spy.mockRestore()
})

/**
 * The waits a `pipe` sleeps between attempts — a timer, on either side — slept as nothing. Each in a TASK,
 * never a microtask: every timer in the process comes through here, and one that re-arms itself would
 * queue the next from each and leave the event loop no turn.
 */
function sleptBy(): number[] {
    const slept: number[] = []
    const spy = spyOn(globalThis, 'setTimeout').mockImplementation(((
        run: () => void,
        wait: number,
    ) => {
        slept.push(wait)
        setImmediate(run)
        return 0
    }) as unknown as typeof setTimeout)
    spies.push(spy)
    return slept
}

/** The waits a `RetryTimer` arms, armed as nothing. */
function armedBy(): number[] {
    const armed: number[] = []
    const spy = spyOn(globalThis, 'setTimeout').mockImplementation(((
        _run: () => void,
        wait: number,
    ) => {
        armed.push(wait)
        return 0
    }) as unknown as typeof setTimeout)
    spies.push(spy)
    return armed
}

test('the floor doubles per retry, stops at the ceiling, and waits out a later Retry-After', () => {
    expect(
        [0, 1, 2, 3].map((attempt) => retryWait(attempt, 250, 1_000)),
    ).toEqual([250, 500, 1_000, 1_000])
    expect(retryWait(0, 250, 1_000, Date.now() - 5_000)).toBe(250)
    expect(retryWait(0, 250, 1_000, Date.now() + 5_000)).toBeGreaterThan(4_900)
})

// THE REVERT: give the pipe its own `250 * 2 ** attempt`, tripled, or `RetryTimer` its own doubling
// with the floor tripled — the two sequences part.
test('a pipe and RetryTimer wait the same sequence from the same floor — 57.10, 46.8', async () => {
    const slept = sleptBy()
    await piped(`${service.url.origin}/down`, { retries: 3 })
    const backoff = new RetryTimer(250, Number.POSITIVE_INFINITY, () => {})
    const armed = armedBy()
    for (let retry = 0; retry < 3; retry += 1) backoff.later()
    expect(slept).toEqual([250, 500, 1_000])
    expect(armed).toEqual(slept)
})

// THE REVERT: wait the `Retry-After` in place of the step in `backoffWait` — `0` is slept where 250 is
// due, while `RetryTimer` arms 250 for the same answer.
test('a Retry-After sooner than the step waits the step, in both — 57.10', async () => {
    const slept = sleptBy()
    await piped(`${service.url.origin}/soon`, { retries: 1 })
    const backoff = new RetryTimer(250, 10_000, () => {})
    const armed = armedBy()
    backoff.later(Date.now())
    expect(slept).toEqual([250])
    expect(armed).toEqual([250])
})

// 46.21 — A `Retry-After` PAST WHAT A TIMER HOLDS is waited as long as one can. THE REVERT: arm what
// `retryWait` answers; a delay past 2 ** 31 - 1 is armed, which a browser fires at once.
test('a Retry-After past 24 days arms the longest delay a timer holds — 46.21', () => {
    const backoff = new RetryTimer(250, 10_000, () => {})
    const armed = armedBy()
    backoff.later(Date.now() + 40 * 86_400_000)
    expect(armed).toEqual([2 ** 31 - 1])
})

// 57.10 — `backoff` IS THE FLOOR THE RULE DOUBLES, OR THE WAIT ITSELF: a number moves where the
// doubling starts, and a function is asked for each retry by its number from 1. THE REVERT: drop
// `backoff` from the pipe's `backoffWait` call, and `[250, 500, 1000]` is slept both times.
test('backoff moves the floor, or names each wait — 57.10', async () => {
    const slept = sleptBy()
    await piped(`${service.url.origin}/down`, { retries: 3, backoff: 1_000 })
    expect(slept).toEqual([1_000, 2_000, 4_000])
    slept.length = 0
    await piped(`${service.url.origin}/down`, {
        retries: 3,
        backoff: (retry) => retry ** 2 * 100,
    })
    expect(slept).toEqual([100, 400, 900])
})

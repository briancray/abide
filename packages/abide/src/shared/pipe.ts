// 57 — A PIPE: steps an item runs through in order, under a budget, with retries, a deadline per
// attempt and a pause — a function to call and a `TransformStream` pair to pipe through.
//
// A BUDGET IS A PIPE'S IDENTITY. `concurrency` counts the items this pipe runs, from every caller and
// every pipe it is a step of (57.8), so one pipe declared once and used in many places is one budget,
// and a pipe written inline in another is its own. There is no separate `limit`: a lane is a pipe.
//
// AN ITEM HOLDS ONE SLOT FOR ITS WHOLE WALK, fan-out included: what one item's streaming step yields
// runs on through the steps after it inside that item's slot, in order (57.4). A step that wants its
// chunks run side by side is a pipe of its own with a `concurrency` of its own.

import { type Failed, isFailed, refusedTransiently, retryAt } from './Failed.ts'
import { isAsyncIterable } from './isAsyncIterable.ts'
import { live } from './live.ts'
import { messageOf } from './messageOf.ts'
import { abortSignal, appStopSignal, runUnder } from './reactive/abortSignal.ts'
import { type Memo, memo, type Reactive, watch } from './reactive/index.ts'
import { isThenable } from './reactive/isThenable.ts'
import { refuse } from './refuse.ts'
import { type Backoff, backoffWait } from './retryWait.ts'
import type { RpcSource } from './rpc.ts'
import { RPC_SOURCE } from './RPC_SOURCE.ts'
import { sleep } from './sleep.ts'
import { SOURCE_MEMBERS } from './SOURCE_MEMBERS.ts'

/** A step's function: the item, and in its options the signal that says its attempt is over. */
type StepFunction = (input: never, options: { signal: AbortSignal }) => unknown

/** What one place in a pipe's steps holds: a function — a pipe is one — or several run at once. */
export type Step = StepFunction | readonly StepFunction[]

/** Where a pipe's items stand. */
export type PipeStatus = {
    waiting: number
    running: number
    done: number
    failed: number
    paused: boolean
}

/** What `pipe` takes beside its steps. */
export type PipeOptions<In = unknown> = {
    /** 57.6 — how many items run at once, counted across every caller and every pipe this one is a step of. `1` by default. */
    concurrency?: number | undefined
    /** 57.7 — the group an item belongs to: `concurrency` is counted for each group rather than for the whole pipe. */
    group?: ((input: In) => string) | undefined
    /** 57.22 — an item's key: a call or a write whose key matches an item waiting or running joins it and is answered as it is, rather than starting one of its own. */
    key?: ((input: In) => string) | undefined
    /** 57.16 — whether `readable` hands on answers in the order items were written, rather than as they finish. `true` by default. */
    ordered?: boolean | undefined
    /** 57.9 — how many times a step's attempt that throws, refuses transiently or times out is made again, or a function given the retry's number and the failure that answers whether to. `0` by default. */
    retries?:
        number | ((retry: number, failure: unknown) => boolean) | undefined
    /** 57.10 — the milliseconds before a retry, doubled for each retry before it, or a function given what `retries` is that answers them; a later `Retry-After` wins. `250` by default. */
    backoff?: Backoff | undefined
    /** 57.12 — the milliseconds an attempt may run before it is aborted. None by default. */
    timeout?: number | undefined
    /** 57.17 — while it reads `true`, no attempt starts and those in flight run on; a function is read live. */
    paused?:
        Reactive<boolean, never, never, boolean> | (() => boolean) | undefined
}

/**
 * A pipe: an async function from an item to its answer, rejected with a step's refusal, and a stream
 * pair an item stream is piped through. A value a page reads is a derived `reactive` calling it.
 */
export type Pipe<In, Out, Fanned extends boolean = false> = ((
    input: In,
    options?: { signal?: AbortSignal | undefined },
) => Promise<Fanned extends true ? Out[] : Out>) & {
    readonly readable: ReadableStream<Out | Failed<string, unknown>>
    readonly writable: WritableStream<In>
    readonly status: Memo<PipeStatus>
    stop(): Promise<void>
}

/** What a step hands on: a function's settled answer, or a chunk where it streams. */
type StepOut<S> = S extends readonly unknown[]
    ? { -readonly [K in keyof S]: StepOut<S[K]> }
    : S extends (...given: never[]) => infer Result
      ? Awaited<Result> extends AsyncIterable<infer Chunk>
          ? Chunk
          : Exclude<Awaited<Result>, Failed<string, unknown>>
      : never
/** Whether a step hands on more than one answer per item. */
type StepFans<S> = S extends readonly unknown[]
    ? false
    : S extends (...given: never[]) => infer Result
      ? Awaited<Result> extends AsyncIterable<unknown>
          ? true
          : false
      : false
type AnyFans<Steps> = Steps extends readonly [infer First, ...infer Rest]
    ? StepFans<First> extends true
        ? true
        : AnyFans<Rest>
    : false
type StepIn<S> = S extends readonly (infer Member)[]
    ? StepIn<Member>
    : S extends (input: infer In, options: { signal: AbortSignal }) => unknown
      ? In
      : never
type LastOut<Steps> = Steps extends readonly [...unknown[], infer Last]
    ? StepOut<Last>
    : never
type FirstIn<Steps> = Steps extends readonly [infer First, ...unknown[]]
    ? StepIn<First>
    : never

/**
 * Steps an item runs through in order, at most `concurrency` items at once — per `group` where one is
 * given — each step's attempt retried, timed out and held as its options say (57).
 */
export function pipe<const Steps extends readonly [Step, ...Step[]]>(
    steps: Steps,
    options?: PipeOptions<FirstIn<Steps>>,
): Pipe<FirstIn<Steps>, LastOut<Steps>, AnyFans<Steps>> {
    // 57.3 — at construction: an array in an array has no one reading.
    for (const step of steps)
        if (Array.isArray(step))
            for (const member of step)
                if (Array.isArray(member))
                    throw new TypeError(
                        'abide: a pipe step run at once is a list of functions and pipes, not of lists. Write the sequence inside it as a pipe. RULEBOOK 57.3.',
                    )
    const runner = new Runner(
        steps as readonly Step[],
        (options ?? {}) as PipeOptions<unknown>,
    )
    const call = (
        input: unknown,
        options?: { signal?: AbortSignal | undefined },
    ): Promise<unknown> => runner.call(input, options?.signal)
    // 16.117 — read by `rpc`: its `GET` the status, and its `push` by `POST`, an item called alone.
    const source = (): RpcSource => ({
        read: runner.status,
        ...SOURCE_MEMBERS.pipe,
        write: () => (item: unknown) => runner.call(item, undefined),
        follow: () => {},
        look: () => {},
        global: undefined,
        args: undefined,
        columns: undefined,
    })
    return Object.defineProperties(call, {
        [RPC_SOURCE]: { value: source },
        status: { get: () => runner.status },
        readable: { get: () => runner.streams().readable },
        writable: { get: () => runner.streams().writable },
        stop: { value: () => runner.stop() },
    }) as unknown as Pipe<FirstIn<Steps>, LastOut<Steps>, AnyFans<Steps>>
}

/** An item waiting for a slot: let in, or turned away — and whether it ends on the pipe's shared signal. */
type Waiter = {
    admit: () => void
    refuse: (reason: unknown) => void
    shared: boolean
}
/** One group's slots: how many items run, and the items waiting for one in the order they came. */
type Lane = {
    group: string
    running: number
    waiting: Waiter[]
}

/** What one item's walk answered: its answers in order, whether a step fanned out, or a refusal. */
type Walked = {
    answers: unknown[]
    fanned: boolean
    refusal: Failed<string, unknown> | undefined
}

/** 57.22-57.24 — an item calls join by its key: its start, its walk, and how many calls wait on it. */
class Joined {
    key: string
    controller: AbortController
    started: Promise<void>
    walked: Promise<Walked>
    callers: number
    constructor(
        key: string,
        controller: AbortController,
        started: Promise<void>,
        walked: Promise<Walked>,
    ) {
        this.key = key
        this.controller = controller
        this.started = started
        this.walked = walked
        this.callers = 0
    }
}

/** One pull of a streaming step, as `runUnder` calls it. */
function pulled(
    iterator: AsyncIterator<unknown>,
): Promise<IteratorResult<unknown>> {
    return iterator.next()
}

/** A streaming step's attempt that yielded: the first chunk, and the rest to come. */
class Streamed {
    first: IteratorResult<unknown>
    iterator: AsyncIterator<unknown>
    // 57.25 — what its attempt was handed, which each later pull runs under too.
    signal: AbortSignal
    constructor(
        first: IteratorResult<unknown>,
        iterator: AsyncIterator<unknown>,
        signal: AbortSignal,
    ) {
        this.first = first
        this.iterator = iterator
        this.signal = signal
    }
}

class Runner {
    steps: readonly Step[]
    concurrency: number
    group: ((input: unknown) => string) | undefined
    key: ((input: unknown) => string) | undefined
    keyed: Map<string, Joined>
    ordered: boolean
    retries: number | ((retry: number, failure: unknown) => boolean)
    backoff: Backoff | undefined
    timeout: number | undefined
    pausedBy: (() => boolean) | undefined
    lanes: Map<string, Lane>
    // 57.11 — per step, the epoch ms before which no attempt of it starts.
    heldUntil: number[]
    resumers: Set<() => void>
    stopping: AbortController
    inFlight: Set<Promise<unknown>>
    counts: PipeStatus
    status: Memo<PipeStatus>
    pair:
        | {
              readable: ReadableStream<unknown>
              writable: WritableStream<unknown>
          }
        | undefined
    unwatch: (() => void) | undefined
    publishing: boolean
    shared: AbortSignal | undefined
    sharedFor: AbortSignal | undefined

    constructor(steps: readonly Step[], options: PipeOptions<unknown>) {
        this.steps = steps
        this.concurrency = options.concurrency ?? 1
        this.group = options.group
        this.key = options.key
        this.keyed = new Map()
        this.ordered = options.ordered ?? true
        this.retries = options.retries ?? 0
        this.backoff = options.backoff
        this.timeout = options.timeout
        const paused = options.paused
        this.pausedBy =
            paused === undefined ? undefined : () => live(paused) === true
        this.lanes = new Map()
        this.heldUntil = []
        for (let index = 0; index < steps.length; index += 1)
            this.heldUntil.push(0)
        this.resumers = new Set()
        this.stopping = new AbortController()
        this.inFlight = new Set()
        this.counts = {
            waiting: 0,
            running: 0,
            done: 0,
            failed: 0,
            paused: this.pausedBy?.() ?? false,
        }
        // 57.21 — ONE VALUE for every caller in the process, a memo the pipe writes from whichever
        // turn moves it: no `Reactive` is the pipe's own (1.1).
        const counts = this.counts
        this.status = memo((): PipeStatus => ({ ...counts }), { global: true })
        this.pair = undefined
        this.unwatch = undefined
        this.publishing = false
        this.shared = undefined
        this.sharedFor = undefined
        // 57.17 — a pause read as state: its turning false is what lets the held attempts start.
        if (this.pausedBy !== undefined) {
            const read = this.pausedBy
            this.unwatch = watch(() => {
                const now = read()
                if (now === this.counts.paused) return
                this.counts.paused = now
                this.publish()
                if (!now) this.resume()
            })
        }
    }

    /**
     * 57.21 — the counts written to `status` once per turn, however many items moved in it: an item
     * moves them three times (waiting, running, done), and a write per move was most of a no-op
     * item's cost against a hand-written lane.
     */
    publish(): void {
        if (this.publishing) return
        this.publishing = true
        queueMicrotask(() => {
            this.publishing = false
            this.status.set({ ...this.counts })
        })
    }

    resume(): void {
        const resumers = this.resumers
        this.resumers = new Set()
        for (const resumer of resumers) resumer()
    }

    /** 57.5, 57.13 — one item, called: its answer, or every answer where a step fanned out; a refusal rejects. */
    async call(input: unknown, signal?: AbortSignal): Promise<unknown> {
        // 57.13 — A SIGNAL HANDED IN IS WHAT THE ITEM ENDS ON, in place of the one read where the
        // call is made: an item started for many callers — a lane under a shared job — is not the
        // first caller's to end. Read only where none is given: inside a `memo` body, the run's own (7.22).
        const told = signal ?? abortSignal()
        let walked: Walked
        if (this.key === undefined) {
            const ended = this.endedBy(told)
            walked = await this.run(
                input,
                ended,
                await this.admitted(input, ended),
            )
        } else walked = await this.follow(this.joined(input), told)
        if (walked.refusal !== undefined) throw walked.refusal
        return walked.fanned ? walked.answers : walked.answers[0]
    }

    /** The lane an unkeyed item runs in, once it holds a slot there under 57.6-57.8: a stopped pipe takes nothing (57.18). */
    async admitted(input: unknown, ended: AbortSignal): Promise<Lane> {
        if (this.stopping.signal.aborted) throw this.stopping.signal.reason
        const lane = this.laneOf(input)
        await this.slot(lane, ended)
        return lane
    }

    /**
     * 57.22 — the item waiting or running under `input`'s key, or one started for it: an item ends
     * on a signal of its own, aborted once no call waits on it (57.13).
     */
    joined(input: unknown): Joined {
        if (this.stopping.signal.aborted) throw this.stopping.signal.reason
        const key = (this.key as (input: unknown) => string)(input)
        const found = this.keyed.get(key)
        if (found !== undefined) return found
        const controller = new AbortController()
        const ended = AbortSignal.any([this.stopping.signal, controller.signal])
        const lane = this.laneOf(input)
        const started = this.slot(lane, ended)
        const joined = new Joined(
            key,
            controller,
            started,
            started.then(() => this.run(input, ended, lane)),
        )
        this.keyed.set(key, joined)
        // Registered ahead of any caller's: the key is free again before a caller hears the answer.
        const forget = (): void => this.forget(joined)
        joined.walked.then(forget, forget)
        return joined
    }

    forget(joined: Joined): void {
        if (this.keyed.get(joined.key) === joined) this.keyed.delete(joined.key)
    }

    /**
     * 57.13, 57.23, 57.24 — one call's wait on a joined item: its answer, or the call's own signal's reason
     * where that aborts first — and the item ended once the last call waiting on it has left.
     */
    follow(joined: Joined, told: AbortSignal): Promise<Walked> {
        return new Promise<Walked>((answered, refused) => {
            joined.callers += 1
            const leave = (): void => {
                joined.callers -= 1
                refused(told.reason)
                if (joined.callers > 0) return
                this.forget(joined)
                joined.controller.abort(told.reason)
            }
            if (told.aborted) {
                leave()
                return
            }
            told.addEventListener('abort', leave, { once: true })
            joined.walked.then(
                (walked) => {
                    told.removeEventListener('abort', leave)
                    answered(walked)
                },
                (thrown: unknown) => {
                    told.removeEventListener('abort', leave)
                    refused(thrown)
                },
            )
        })
    }

    /** An item holding its slot: its walk through every step, counted, and the slot handed on. */
    async run(input: unknown, ended: AbortSignal, lane: Lane): Promise<Walked> {
        const walk = this.walk(input, ended)
        this.inFlight.add(walk)
        try {
            const walked = await walk
            if (walked.refusal === undefined) this.counts.done += 1
            else this.counts.failed += 1
            return walked
        } catch (thrown) {
            this.counts.failed += 1
            throw thrown
        } finally {
            this.inFlight.delete(walk)
            this.counts.running -= 1
            this.publish()
            this.release(lane)
        }
    }

    /**
     * 57.13 — the signal an item ends on: the pipe's stop, and the caller's or else the stop it was
     * called under. ONE SIGNAL FOR EVERY ITEM in the common case — called outside a body with no
     * signal of its own — made again only where the app's stop has been renewed (7.21): a combined
     * signal per item was a third of a no-op item's cost against a hand-written lane.
     */
    endedBy(told: AbortSignal): AbortSignal {
        if (told === appStopSignal()) {
            if (this.sharedFor !== told) {
                this.sharedFor = told
                const shared = AbortSignal.any([this.stopping.signal, told])
                this.shared = shared
                // 57.18 — every item waiting on it turned away by one listener.
                shared.addEventListener(
                    'abort',
                    () => {
                        for (const lane of this.lanes.values()) {
                            const kept: Waiter[] = []
                            for (const waiter of lane.waiting)
                                if (waiter.shared) waiter.refuse(shared.reason)
                                else kept.push(waiter)
                            lane.waiting = kept
                        }
                    },
                    { once: true },
                )
            }
            return this.shared as AbortSignal
        }
        return AbortSignal.any([this.stopping.signal, told])
    }

    laneOf(input: unknown): Lane {
        // 57.7 — `concurrency` counts per group.
        const group = this.group === undefined ? '' : this.group(input)
        let lane = this.lanes.get(group)
        if (lane === undefined) {
            lane = { group, running: 0, waiting: [] }
            this.lanes.set(group, lane)
        }
        return lane
    }

    /** 57.6 — waits for a slot in `lane`, in the order items came. */
    async slot(lane: Lane, ended: AbortSignal): Promise<void> {
        if (lane.running < this.concurrency) {
            lane.running += 1
            this.counts.running += 1
            this.publish()
            return
        }
        this.counts.waiting += 1
        this.publish()
        await new Promise<void>((admitted, refused) => {
            const waiter: Waiter = {
                admit: admitted,
                refuse: (reason) => {
                    this.counts.waiting -= 1
                    this.publish()
                    refused(reason)
                },
                shared: ended === this.shared,
            }
            if (ended.aborted) {
                waiter.refuse(ended.reason)
                return
            }
            lane.waiting.push(waiter)
            // ITS OWN LISTENER ONLY ON ITS OWN SIGNAL. An item ending on the shared one is turned
            // away by that signal's one listener (`endedBy`): a listener per waiting item on one
            // signal made each removal a scan of every other, and a long queue quadratic.
            if (waiter.shared) return
            const leave = (): void => {
                const at = lane.waiting.indexOf(waiter)
                if (at === -1) return
                lane.waiting.splice(at, 1)
                waiter.refuse(ended.reason)
            }
            ended.addEventListener('abort', leave, { once: true })
            waiter.admit = () => {
                ended.removeEventListener('abort', leave)
                admitted()
            }
        })
        // The slot was handed over by `release` with `running` left where it was.
        this.counts.waiting -= 1
        this.counts.running += 1
        this.publish()
    }

    release(lane: Lane): void {
        const next = lane.waiting.shift()
        if (next !== undefined) next.admit()
        else {
            lane.running -= 1
            // A group is an input's, and a pipe meets as many as it is ever handed: an idle one is let go of.
            if (this.group !== undefined && lane.running === 0)
                this.lanes.delete(lane.group)
        }
    }

    /** 57.1, 57.4 — the item through every step, a fanned step's chunks through the rest in order. */
    async walk(input: unknown, ended: AbortSignal): Promise<Walked> {
        const walked: Walked = {
            answers: [],
            fanned: false,
            refusal: undefined,
        }
        await this.from(0, input, ended, walked)
        return walked
    }

    async from(
        index: number,
        input: unknown,
        ended: AbortSignal,
        walked: Walked,
    ): Promise<void> {
        if (walked.refusal !== undefined) return
        if (index === this.steps.length) {
            walked.answers.push(input)
            return
        }
        const answer = await this.attempts(index, input, ended)
        if (answer instanceof Streamed) {
            walked.fanned = true
            let step = answer.first
            while (step.done !== true) {
                await this.from(index + 1, step.value, ended, walked)
                if (walked.refusal !== undefined) {
                    await answer.iterator.return?.()
                    return
                }
                // 57.14 — past its first chunk, a stream's failure is the item's: no attempt again.
                step = await runUnder(
                    answer.signal,
                    pulled,
                    answer.iterator,
                    undefined,
                )
            }
            return
        }
        if (isFailed(answer)) {
            walked.refusal = answer
            return
        }
        await this.from(index + 1, answer, ended, walked)
    }

    /** 57.9-57.12 — a step's attempts: retried, spaced, held and timed out as the options say. */
    async attempts(
        index: number,
        input: unknown,
        ended: AbortSignal,
    ): Promise<unknown> {
        for (let attempt = 0; ; attempt += 1) {
            // The common attempt is neither held nor paused, and waits on nothing.
            if (
                ended.aborted ||
                (this.heldUntil[index] as number) > Date.now() ||
                this.pausedBy?.() === true
            )
                await this.ready(index, ended)
            const deadline =
                this.timeout === undefined
                    ? undefined
                    : AbortSignal.timeout(this.timeout)
            const signal =
                deadline === undefined
                    ? ended
                    : AbortSignal.any([ended, deadline])
            let answer: unknown
            let failure: unknown
            let failed = false
            try {
                answer = await this.attempt(
                    this.steps[index] as Step,
                    input,
                    signal,
                )
            } catch (thrown) {
                // 57.13 — the item's end is not a failure to try again.
                if (ended.aborted) throw ended.reason
                // 57.5 — A REFUSAL REJECTED IS THE STEP'S ANSWER, as one returned is: a handler call or a
                // pipe called as a step rejects with what it refused.
                if (isFailed(thrown)) answer = thrown
                else {
                    failed = true
                    failure = thrown
                }
            }
            if (!failed && !(isFailed(answer) && refusedTransiently(answer)))
                return answer
            // 57.9 — a count of retries, or a function deciding each one.
            if (
                typeof this.retries === 'function'
                    ? !this.retries(attempt + 1, failed ? failure : answer)
                    : attempt >= this.retries
            ) {
                if (failed) throw failure
                return answer
            }
            // 57.11 — a `Retry-After` holds the step for every item, not this one alone.
            const notBefore = failed ? undefined : retryAt(answer as object)
            if (notBefore !== undefined)
                this.heldUntil[index] = Math.max(
                    this.heldUntil[index] as number,
                    notBefore,
                )
            // 57.10 — the one rule every retry is timed by.
            await sleep(
                backoffWait(
                    this.backoff,
                    attempt,
                    250,
                    failed ? failure : answer,
                    notBefore,
                ),
                ended,
            )
        }
    }

    /** One attempt of one step: its answer settled, or the first chunk of a stream it answered. */
    async attempt(
        step: Step,
        input: unknown,
        signal: AbortSignal,
    ): Promise<unknown> {
        if (Array.isArray(step)) {
            // 57.2 — the same input to each at once, and their answers in their order.
            const runs: Promise<unknown>[] = []
            for (const member of step)
                runs.push(this.attempt(member as Step, input, signal))
            const answers = await Promise.all(runs)
            for (const answer of answers) if (isFailed(answer)) return answer
            return answers
        }
        let answer = runUnder(
            signal,
            step as (input: unknown, options: object) => unknown,
            input,
            { signal },
        )
        // A `Reactive` is thenable and iterable (1.4): its value is the step's answer, settled here
        // ahead of the iterable check, as a promise's is.
        if (isThenable(answer)) answer = await answer
        if (isAsyncIterable(answer)) {
            const iterator = answer[Symbol.asyncIterator]()
            const first = await runUnder(signal, pulled, iterator, undefined)
            return new Streamed(first, iterator, signal)
        }
        return answer
    }

    /** 57.11, 57.17, 57.18 — waits out the step's hold and the pause, or the item's end. */
    async ready(index: number, ended: AbortSignal): Promise<void> {
        for (;;) {
            if (ended.aborted) throw ended.reason
            const held = (this.heldUntil[index] as number) - Date.now()
            if (held > 0) {
                await sleep(held, ended)
                continue
            }
            if (this.pausedBy?.() === true) {
                // 57.21 — an item the pause holds starts no attempt (57.17), so it is counted
                // waiting until the pause lifts, its slot kept.
                this.counts.running -= 1
                this.counts.waiting += 1
                this.publish()
                try {
                    await new Promise<void>((resumed, refused) => {
                        const leave = (): void => {
                            this.resumers.delete(resumer)
                            refused(ended.reason)
                        }
                        const resumer = (): void => {
                            ended.removeEventListener('abort', leave)
                            resumed()
                        }
                        ended.addEventListener('abort', leave, { once: true })
                        this.resumers.add(resumer)
                    })
                } finally {
                    this.counts.waiting -= 1
                    this.counts.running += 1
                    this.publish()
                }
                continue
            }
            return
        }
    }

    /** 57.18 — every attempt aborted, every later call refused, settled once nothing runs. */
    async stop(): Promise<void> {
        if (!this.stopping.signal.aborted) {
            this.stopping.abort(refuse.aborted())
            this.unwatch?.()
        }
        await Promise.allSettled([...this.inFlight])
    }

    /** 57.16, 57.19, 57.20, 57.26 — the stream pair, made on first reach and the same pair after. */
    streams(): {
        readable: ReadableStream<unknown>
        writable: WritableStream<unknown>
    } {
        if (this.pair !== undefined) return this.pair
        let out!: ReadableStreamDefaultController<unknown>
        const readable = new ReadableStream<unknown>({
            start(controller) {
                out = controller
            },
            // 57.26 — nothing reads what it would answer, so it stops, and what ends late is let go of.
            cancel: () => {
                open = false
                return this.stop()
            },
        })
        let open = true
        const leave = (answers: unknown[]): void => {
            if (open) for (const answer of answers) out.enqueue(answer)
        }
        let written = 0
        let next = 0
        const finished = new Map<number, unknown[]>()
        const pending = new Set<Promise<void>>()
        const flush = (): void => {
            while (finished.has(next)) {
                leave(finished.get(next) as unknown[])
                finished.delete(next)
                next += 1
            }
        }
        const told = abortSignal()
        const writable = new WritableStream<unknown>({
            write: async (input) => {
                const sequence = written
                written += 1
                // 57.20 — the write waits for the slot the item runs in: its own, or the one it joined.
                let walked: Promise<Walked>
                let joined: Joined | undefined
                if (this.key === undefined) {
                    const ended = this.endedBy(told)
                    walked = this.run(
                        input,
                        ended,
                        await this.admitted(input, ended),
                    )
                } else {
                    joined = this.joined(input)
                    walked = this.follow(joined, told)
                }
                const done = walked
                    .then(
                        (walked) =>
                            walked.refusal === undefined
                                ? walked.answers
                                : [walked.refusal],
                        // 57.15 — on the stream, a failure leaves as a refusal and the stream runs on.
                        (thrown: unknown) => [refuse(500, messageOf(thrown))],
                    )
                    .then((answers) => {
                        if (this.ordered) {
                            finished.set(sequence, answers)
                            flush()
                        } else leave(answers)
                    })
                pending.add(done)
                void done.finally(() => pending.delete(done))
                if (joined !== undefined) await joined.started
            },
            close: async () => {
                // 57.19 — the readable side ends once every item written has left.
                await Promise.allSettled([...pending])
                if (open) out.close()
            },
            abort: async (reason) => {
                await this.stop()
                open = false
                out.error(reason)
            },
        })
        this.pair = { readable, writable }
        return this.pair
    }
}

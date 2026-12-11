// 55.1 — WHAT AN IMPORT OF A WORKER FILE CALLS: each export's stand-in starts a thread for the call
// (55.4), posts the call to it, answers what the export answered there — a promise, or an async
// generator pulled a chunk at a time (55.5) — and ends the thread once the call is done (55.11).

import { isRecord } from '../isRecord.ts'
import { abortSignal } from '../reactive/abortSignal.ts'
import { THREAD_CONTEXT } from './THREAD_CONTEXT.ts'
import type { FromWorker, ToWorker } from './WorkerMessage.ts'

/** One call's thread: what posts to it, and what ends it — which a second time does nothing. */
type Thread = { post: (message: ToWorker) => void; end: () => void }

/** The stand-ins' side of one worker file. `file` names it in an error. */
export class WorkerModule {
    #file: string
    #spawn: () => Worker

    constructor(file: string, spawn: () => Worker) {
        this.#file = file
        this.#spawn = spawn
    }

    /** 55.12 — the export `name` called with `args`, settled as the promise it returned settles. */
    call(name: string, args: unknown[]): Promise<unknown> {
        return new Promise((resolve, reject) => {
            const thread = this.#started(
                name,
                args,
                (message) => {
                    thread.end()
                    if ('error' in message) reject(message.error)
                    else resolve(message.value)
                },
                reject,
            )
        })
    }

    /** 55.5 — the export `name` called with `args`, each chunk pulled from the thread as it is read. */
    async *stream(
        name: string,
        args: unknown[],
    ): AsyncGenerator<unknown, unknown> {
        const landed: FromWorker[] = []
        let failure: { error: unknown } | undefined
        let wake = () => {}
        const thread = this.#started(
            name,
            args,
            (message) => {
                landed.push(message)
                wake()
            },
            (error) => {
                failure = { error }
                wake()
            },
        )
        const next = async (): Promise<FromWorker> => {
            while (landed.length === 0 && failure === undefined)
                await new Promise<void>((done) => (wake = done))
            if (failure !== undefined) throw failure.error
            return landed.shift() as FromWorker
        }
        let ended = false
        try {
            for (;;) {
                thread.post({ pull: true })
                const message = await next()
                if ('error' in message) {
                    ended = true
                    throw message.error
                }
                if (message.done) {
                    ended = true
                    return message.value
                }
                yield message.value
            }
        } finally {
            // 55.7 — a consumer that stopped reading stops the generator in the thread, and waits
            // on its `finally` as a `for await` broken off waits on a generator's own.
            if (!ended && failure === undefined) {
                thread.post({ stop: true })
                const stopped = await next()
                if ('error' in stopped) throw stopped.error
            }
            thread.end()
        }
    }

    // Starts the call's thread and posts the call, ending the thread where a signal among its
    // arguments aborts (55.6) — or, given none, where the one `abortSignal` answers does (55.8) — or
    // where the thread fails (55.9). A call whose signal had aborted already starts none. `answer` hears each message, and `fail` what
    // ended the call otherwise.
    #started(
        name: string,
        args: unknown[],
        answer: (message: FromWorker) => void,
        fail: (error: unknown) => void,
    ): Thread {
        const signals: number[] = []
        const optionSignals: number[] = []
        const ending: AbortSignal[] = []
        const sent = args.slice()
        for (let at = 0; at < sent.length; at += 1) {
            const given = sent[at]
            if (given instanceof AbortSignal) {
                signals.push(at)
                sent[at] = undefined
                ending.push(given)
                continue
            }
            // 55.6 — the `signal` of an options object, which is how a pipe's step is handed its own.
            // Its own, since a `Request` has one too and is no object a spread keeps.
            if (
                !isRecord(given) ||
                !Object.hasOwn(given, 'signal') ||
                !(given.signal instanceof AbortSignal)
            )
                continue
            optionSignals.push(at)
            sent[at] = { ...given, signal: undefined }
            ending.push(given.signal)
        }
        // 55.8 — A SIGNAL HANDED IN IS WHAT THE CALL ENDS ON, as a pipe's item does (57.13): a draw
        // many requests wait on is not the first requester's to end. Read only where none is given,
        // and rejected then with the stop's own abort, which was asked for and is no failure (37.28).
        if (ending.length === 0) ending.push(abortSignal())
        for (const signal of ending)
            if (signal.aborted) {
                fail(signal.reason)
                return ENDED
            }
        const worker = this.#spawn()
        let ended = false
        const thread: Thread = {
            post: (message) => {
                if (!ended) worker.postMessage(message)
            },
            end: () => {
                if (ended) return
                ended = true
                for (const signal of ending)
                    signal.removeEventListener('abort', abort)
                worker.terminate()
            },
        }
        // Rejected with the reason of whichever signal aborted first.
        function abort(this: AbortSignal) {
            thread.end()
            fail(this.reason)
        }
        for (const signal of ending)
            signal.addEventListener('abort', abort, { once: true })
        worker.onmessage = ({ data }: MessageEvent<FromWorker>) => answer(data)
        worker.onerror = (event) => {
            event.preventDefault()
            thread.end()
            fail(
                new Error(
                    `abide: ${this.#file} failed in its worker: ${event.message}. RULEBOOK 55.9.`,
                ),
            )
        }
        let context: Record<string, unknown> | undefined
        try {
            context = contextSent()
            worker.postMessage({
                name,
                args: sent,
                signals,
                optionSignals,
                context,
            } satisfies ToWorker)
        } catch (thrown) {
            // 55.2 — an argument the thread cannot be handed rejects the call; 55.17 — and so does a
            // context it cannot be, named.
            thread.end()
            fail(refusedContext(this.#file, context) ?? thrown)
        }
        return thread
    }
}

/** 55.15, 55.16 — what each `THREAD_CONTEXT` entry sends with a call, or none where nothing registered. */
function contextSent(): Record<string, unknown> | undefined {
    if (THREAD_CONTEXT.size === 0) return undefined
    const context: Record<string, unknown> = {}
    for (const [name, entry] of THREAD_CONTEXT) context[name] = entry.send()
    return context
}

/**
 * 55.17 — the first field of `context` the structured clone algorithm refuses, as an error naming it
 * and the file, or `undefined` where all of it clones and the refusal was an argument's.
 */
function refusedContext(
    file: string,
    context: Record<string, unknown> | undefined,
): Error | undefined {
    if (context === undefined) return undefined
    for (const [name, value] of Object.entries(context)) {
        const fields = isRecord(value) ? Object.entries(value) : [['', value]]
        for (const [field, held] of fields)
            try {
                structuredClone(held)
            } catch (thrown) {
                return new Error(
                    `abide: ${file}'s thread cannot be handed ${field === '' ? name : `${name}.${field}`}, which the structured clone algorithm refuses. RULEBOOK 55.17.`,
                    { cause: thrown },
                )
            }
    }
    return undefined
}

/** A call that never started a thread: nothing to post to, nothing to end. */
const ENDED: Thread = { post: () => {}, end: () => {} }

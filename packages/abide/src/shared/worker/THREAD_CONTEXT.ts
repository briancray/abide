/**
 * 55.15, 55.16 — WHAT A THREAD IS HANDED OF THE PROCESS THAT STARTED IT, by name: each server module
 * that answers differently in a thread registers what it sends with a call and what it does with it
 * received. Empty in a browser, so a call there carries none.
 *
 * A leaf, because `WorkerModule` and `serveWorker` run on both sides and the modules registering
 * here are the server's.
 */
export const THREAD_CONTEXT = new Map<
    string,
    { send(): unknown; receive(value: unknown): void }
>()

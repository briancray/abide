// 11.32 — WHERE A VALUE IS FILED. A `reactive` without `global` is request-local on a server and
// process-local in a browser, and this module is the whole of how the reactive core tells the two
// apart: a PROVIDER the server installs, and nothing at all in a browser.
//
// A SLOT RATHER THAN AN IMPORT. The scope a server keeps is an `AsyncLocalStorage`, which this seam
// cannot name — a browser bundle that reached `node:async_hooks` would not build. So the server
// fills `SCOPING.provider` (`#server/requestScope.ts`) and the core asks the slot, and a browser,
// where nothing fills it, pays one load of a `null` wherever the core asks.

import type { Cell } from './cellShape.ts'

export type Scope = {
    /**
     * One instance per value filed OUTSIDE any scope and reached inside this one — see `scoped.ts`.
     *
     * A `Map` rather than a `WeakMap` because the scope is the shorter life: it is dropped with its
     * request, and everything it holds goes with it.
     */
    instances: Map<object, unknown>
    /**
     * 12.5 — every `watch` opened in this scope, stopped at its teardown (`releaseScope` on a server).
     * Left running, a render's watches stayed subscribed for the life of the process and woke at
     * every write to anything they read, one dead request at a time.
     */
    stops: (() => void)[]
    /**
     * 41.37 — told of the record of every value read through a forwarder while a page renders, or
     * `undefined` in every scope no page has begun in.
     */
    reread: ((cell: Cell) => void) | undefined
}

type Scoping = {
    current(): Scope | undefined
    /**
     * The stops of the server work running — a request's scope, or a `render` outside every request —
     * or `undefined` where none is.
     *
     * 12.5 — what a `watch` opened in that work is stopped with. 22.11 — and whether the work running
     * is a server's at all.
     */
    serverStops(): (() => void)[] | undefined
    /**
     * Runs `body` with `scope` as the current one, and `undefined` as no scope at all.
     *
     * A body is run under the scope its value was built in, and an effect under the scope its
     * `watch` was opened in, rather than the ambient one — which is whichever request scheduled
     * the drain the body or effect is running in.
     */
    run<Given, Result>(
        scope: Scope | undefined,
        body: (given: Given) => Result,
        given: Given,
    ): Result
    /**
     * `run`, marking the work a `global` value's run — what `assistant` reads to tell a run no
     * request owns from the request it runs in (44.57).
     */
    runGlobal<Given, Result>(
        scope: Scope | undefined,
        body: (given: Given) => Result,
        given: Given,
    ): Result
    /**
     * Told of every unkeyed `reactive` filed as a forwarder with its home built (`scoped.ts`).
     *
     * 41.34 — the server keeps each a module declared whose home has a load in flight, for every
     * render to build up front.
     */
    filed(forwarder: unknown): void
    /**
     * `run`, as `mark`'s run of its value: what `abortSignal` reads after every `await` the run makes
     * (7.24), which a browser has no way to carry.
     */
    runAs<Given, Result>(
        mark: RunMark,
        scope: Scope | undefined,
        body: (given: Given) => Result,
        given: Given,
        global: boolean,
    ): Result
    /** The run `runAs` carries to this point, or `undefined` outside every one. */
    currentRun(): RunMark | undefined
    /**
     * The signal of the request `scope` answers, aborted by 7.20's stop too — or `undefined` where
     * `scope` answers none (7.25).
     */
    requestSignal(scope: Scope | undefined): AbortSignal | undefined
    /**
     * The signal of the work running outside every run: the request's (7.25), or the `job` run's it
     * is owned by (54.32), or a `pipe`'s step's (57.25) — or `undefined` where neither is.
     */
    ownerSignal(): AbortSignal | undefined
    /** `body` in the request it is called in and outside every run, `signal` its owner's: 57.25. */
    runUnder<Given, Options, Result>(
        signal: AbortSignal,
        body: (given: Given, options: Options) => Result,
        given: Given,
        options: Options,
    ): Result
}

/** A value's run as a server carries it: the value, and the `runEpoch` the run started at. */
export type RunMark = { cell: Cell; epoch: number }

export const SCOPING: { provider: Scoping | null } = { provider: null }

export function currentScope(): Scope | undefined {
    const provider = SCOPING.provider
    return provider === null ? undefined : provider.current()
}

/** What a `watch` opened now is stopped with on a server — 12.5 — or `undefined` in a browser. */
export function serverStops(): (() => void)[] | undefined {
    const provider = SCOPING.provider
    return provider === null ? undefined : provider.serverStops()
}

/**
 * Runs `body` under `scope` and returns what it returns — marked a `global` value's run where `global`.
 *
 * Called straight through where there is no provider, or where `scope` is already the current one,
 * which inside a render it almost always is.
 */
export function runInScope<Given, Result>(
    scope: Scope | undefined,
    body: (given: Given) => Result,
    given: Given,
    global = false,
): Result {
    const provider = SCOPING.provider
    if (provider === null) return body(given)
    if (global) return provider.runGlobal(scope, body, given)
    return provider.current() === scope
        ? body(given)
        : provider.run(scope, body, given)
}

/**
 * `runInScope` for `cell`'s body, carried across its `await`s as that run on a server (7.24).
 *
 * A BROWSER PAYS ONE LOAD OF A `null`, and `abortSignal` reads its run off the stack instead.
 */
export function runAsRun<Given, Result>(
    cell: Cell,
    body: (given: Given) => Result,
    given: Given,
): Result {
    const provider = SCOPING.provider
    if (provider === null) return body(given)
    return provider.runAs(
        { cell, epoch: cell.runEpoch },
        cell.scope,
        body,
        given,
        cell.global,
    )
}

import { AsyncLocalStorage } from 'node:async_hooks' // bun implements AsyncLocalStorage and has no context-carrying api of its own

/**
 * 47.64 — `run` in the context no scope is open in, as this module loads: for work that outlives the
 * call that began it — a table's watch, its poll — which a transaction's scope must not reach, or every
 * statement it runs would run on that transaction, and on after it ended.
 */
export const outside: <T>(run: () => T) => T = AsyncLocalStorage.snapshot()

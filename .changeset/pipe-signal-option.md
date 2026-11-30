---
"@abide/abide": minor
---

**BREAKING:** a `pipe` hands each step `{ signal }` and is called with the same, so a `memo` is a step as it is: `pipe([(id, signal) => …])` is `pipe([(id, { signal }) => …])`, and `enrich(id, signal)` is `enrich(id, { signal })` (57.13). `abide upgrade` rewrites both (38.244). `abortSignal()` in a step answers the step's own signal (57.25), and a worker export takes a signal in an options object (55.6)

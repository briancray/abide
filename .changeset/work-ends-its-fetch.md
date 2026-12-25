---
'@abide/abide': minor
---

`fetchAndHandle` given no `signal` ends with the work it was called in, as a `pipe`'s item and a worker's thread do: a replaced `memo` run, a `pipe` step past its `timeout`, a request whose caller hung up and the app's stop each end the request it was waiting on, and it rejects with that abort. Pass `signal: null` for a fetch that outlives them (RULEBOOK 54.8).

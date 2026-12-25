---
'@abide/abide': minor
---

A page reading an `rpc` over a `ledger` carries on past the last entry it holds when its connection drops and comes back, rather than being sent every entry again. An event stream of one gives each entry an `id`, so an `EventSource` resumes by its `Last-Event-ID` too (RULEBOOK 18.50, 18.51).

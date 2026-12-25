---
'@abide/abide': minor
---

Breaking: an `rpc` over a source is held to its types on every verb, not on its read alone. Each write a `table`, `job`, `pipe`, `ledger`, `memo` or value answers is published on OpenAPI and MCP with what it takes, and a request that does not hold is refused at 422 before the write runs: a job typed a number no longer runs on text, and a row missing a column its type requires is refused (RULEBOOK 19.36).

A write from a page takes `signal`, `offline` and `onprogress`, so one made offline waits in `outbox`, an `append` takes its `key` and is kept once however often it is sent, and a refused write now rejects its promise where it settled to the refusal. A ledger's `schema` refuses with a `ValidationError` in place of a `TypeError`. A Mac build reaching a web build's `rpc` over a source writes to it by the same members, where it failed to start (RULEBOOK 16.144, 46.23, 58.3, 16.137).

Migration: a row sent to an `upsert` over HTTP carries every column its type requires, `null` where there is none; code that read a refusal off what a write resolved to catches it instead; and code that caught a ledger's `TypeError` narrows on `ValidationError`.

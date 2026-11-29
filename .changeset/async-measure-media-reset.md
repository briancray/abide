---
"@abide/harness": minor
"@abide/abide": patch
---

`measure` from `@abide/harness/measure` and `@abide/harness/abide` counts an async body until it settles: a body answering a thenable keeps the case armed across its awaits and `measure` answers a promise of the record, while a synchronous body still answers the record itself. Every counted call in that window lands in the record, and a second `measure` or a `time` before it settles throws (RULEBOOK 43.50, 43.51).

Under `bun test` with `@abide/abide/test` preloaded, `media` holds its query per test: the preload drops every held query and its `change` listener between tests, so a `matchMedia` fake a later test installs is asked (RULEBOOK 38.238).

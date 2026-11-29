---
'@abide/abide': patch
---

`s.set` adopts a streaming `Rpc` call's answer, at runtime and by type (16.107). The settled-write fast paths stored the answer object itself, since a stream has no `then`, and `set`'s type refused it; both now read the entry the answer carries, so `rows.set(streamRows(args))` works as `reactive(() => streamRows(args))` did. A bare async iterable is still refused, since it carries no entry.

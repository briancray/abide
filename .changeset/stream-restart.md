---
"@abide/abide": patch
---

`refresh` and `invalidate` take in whatever a body hands back after it has handed back a stream, where a promise, a plain value or a failure threw `iterable[Symbol.asyncIterator] is not a function`; and a stream replaced by a plain value is cancelled, where its next chunk landed over that value (9.6)

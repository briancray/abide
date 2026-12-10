---
'@abide/harness': minor
'@abide/abide': patch
---

`stalls` from `@abide/harness/server` runs a call once and reports where the event loop stood still: the longest stretch, every stretch of a frame or more with the `performance.measure` spans it fell in, and each span's duration by name. ABIDE.md points a slow server at it.

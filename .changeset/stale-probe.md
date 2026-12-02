---
"@abide/abide": minor
---

`stale` asks whether an invalidate has marked a value, or any value in a selection, so its next read loads again: `s.stale()`, `stale()`, `stale({ tags })` and a handler's or memo's `stale(pattern)`. Asking runs nothing, and an invalidate wakes only its readers (3.16-3.18, 7.14, 13.21)

---
"@abide/abide": patch
---

`abide check` no longer warns on a mutation called inside an `s.watch` effect, which is `watch` narrowed to `s` and tracks nothing (12.9, 14.6, 38.239)

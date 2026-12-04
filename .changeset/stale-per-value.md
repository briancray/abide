---
"@abide/abide": patch
---

An invalidate, and the read that settles it, wake only the `stale()` readers of the values they move rather than every `stale()` reader on the page (3.18)

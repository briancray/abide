---
"@abide/abide": patch
---

a `reactive` or `memo` body that hands back a stream keeps the signal `abortSignal()` gave it until its next run, where it was aborted as the stream began (7.23)

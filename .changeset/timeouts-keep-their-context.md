---
"@abide/harness": patch
---

`@abide/harness/preload` leaves bun's own `setTimeout` and `clearTimeout` the globals, so a 0 ms timeout runs in the async context it was set in, rather than in that of whichever pending one was set first (RULEBOOK 43.52)

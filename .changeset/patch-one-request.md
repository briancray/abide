---
'@abide/abide': patch
---

A `patch` of a `reactive` a module declares no longer reaches other requests. The opening value was one object every request shared, and a patch mutates in place, so one caller's change was what the next caller opened at. The first patch in a request now writes to a copy (RULEBOOK 11.90).

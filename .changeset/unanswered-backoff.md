---
'@abide/abide': patch
---

A `GET` given `offline` whose server stays down is asked again on a wait that doubles from 5 seconds to a minute, and no sooner than a `Retry-After`, rather than every 5 seconds (RULEBOOK 16.142).

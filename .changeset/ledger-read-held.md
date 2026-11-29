---
"@abide/abide": minor
---

A `Ledger` read that ends: `calls({ live: false })` hands on the entries kept when it is first read and then ends, rather than waiting for the next (RULEBOOK 58.19, 58.5), so `Array.fromAsync(calls({ live: false }))` is the log as it stands. `live` sits beside `from` or `cursor` — `calls({ from: 10, live: false })`, `calls({ cursor: 'digest', live: false })` — and a cursor read moves its cursor as any read does (58.6). The `job` page now shows a run handed the signed-in person and a cookie preference by its caller, since a run is outside every request (54.32, 54.19).

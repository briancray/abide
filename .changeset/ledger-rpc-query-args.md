---
'@abide/abide': patch
---

An `rpc` over a `ledger` reads `?from=5&live=false` as the position 5 and a read that ends, rather than as text it could not use, and hands `live` on to the ledger's read; `?from=abc` or `?live=maybe` is refused at 422 (RULEBOOK 16.117, 16.123).

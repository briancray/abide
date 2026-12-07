---
"@abide/abide": patch
---

the router keeps the scroll each history entry was left at in `sessionStorage` alone, rather than in `history.state` as well: `history.state` now holds only the entry's `{ index }`, and a back, a forward and a reload restore from the one store (30.29, 30.30).

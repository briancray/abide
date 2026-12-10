---
'@abide/abide': patch
---

`database` no longer records planner statistics for a virtual table's shadow tables (RULEBOOK 47.58). An FTS5 index analysed while empty had its `_data` table described at two rows, and each insert into the growing index then cost more than the last: 100k rows took 20 s instead of 5.7 s. Both of 47.44's analyses now run `PRAGMA optimize`'s own `ANALYZE`s minus those, bounded by SQLite's analysis limit. ABIDE.md now says CPU-heavy work goes in a worker file.

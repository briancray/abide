---
"@abide/abide": minor
---

an `abide:sql` debug channel: each `sql` call and each `table` read, delete and write batch is an internal span carrying its statement text and row count, never a bound value (RULEBOOK 47.54-47.57)

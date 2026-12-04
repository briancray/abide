---
"@abide/abide": minor
---

Breaking: SQLite is abide's database. `database` no longer takes `adapter: 'postgres'`, an opener has no `transaction` (call `db().transaction` from `bun:sqlite`), and `store.database`, `table` and `sql` take a `bun:sqlite` `Database` or an opener of one, never a `Bun.SQL`. RULEBOOK 47.58-47.77 are withdrawn.

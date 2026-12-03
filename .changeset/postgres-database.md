---
"@abide/abide": minor
---

`database` opens a Postgres database through `Bun.SQL` with `adapter: 'postgres'`, and SQLite stays the default. The same opener, `sql`, `table`, migrations, change log and `rpc` refresh work over both; over Postgres every call answers a promise. An opener's new `transaction` runs its body in one transaction on either (47.58-47.77)

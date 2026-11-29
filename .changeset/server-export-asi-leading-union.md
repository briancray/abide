---
"@abide/abide": patch
---

A `<script server>` export's `rpc` now closes where JavaScript ends the statement: a call, `try`, `throw` or `switch` on the next line with no `;` between was wrapped into the value, failing `abide check` with TS1005 and building an invalid server module (RULEBOOK 16.70). `abide format` no longer refuses a file whose union or intersection `bun fmt` breaks over lines with a leading `|` or `&` (RULEBOOK 38.127).

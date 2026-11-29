---
'@abide/abide': patch
---

An `rpc` over a `table` reads its `GET`'s match off the query by the type each column declares: `?amount={"gt":50}` compares with the number 50, `?active=true` matches a `BOOLEAN` column's stored 1, `?closed=null` matches NULL and a repeated name is a list, where each arrived as text SQLite compared as text; `?amount=abc` or `?amount={"over":1}` is refused at 422. An app's own `args` still wins (RULEBOOK 16.124). A query member whose schema declares a value beside a list now reads as that value when given once, rather than as a list of one (RULEBOOK 19.31).

---
"@abide/abide": minor
---

`rpc.GET`, `rpc.POST`, `rpc.PUT`, `rpc.PATCH` and `rpc.DELETE`: `rpc` answering one verb, named by the member — `rpc.POST(f)` is `rpc(f, { methods: ['POST'] })`, and `rpc.GET(table)` a source read alone (RULEBOOK 16.122). `methods` is unchanged, and refused beside a member. `abide upgrade` now hands a later migration the files an earlier one moved, at their new paths (38.237).

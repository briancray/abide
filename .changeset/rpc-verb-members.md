---
"@abide/abide": minor
---

`rpc.GET`, `rpc.POST`, `rpc.PUT`, `rpc.PATCH` and `rpc.DELETE`: `rpc` answering one verb, named by the member — `rpc.POST(f)` for what was `rpc(f, { methods: ['POST'] })`, and `rpc.GET(table)` for a source read alone. `methods` is now refused over a function and when it names one verb, and stays for a value or a source answering two or more (RULEBOOK 16.111, 16.112, 16.122). `abide upgrade` rewrites each single-verb `methods` onto its member (38.237), and a migration now sees a file an earlier one moved (38.238).

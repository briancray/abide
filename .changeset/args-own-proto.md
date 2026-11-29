---
"@abide/abide": patch
---

An rpc's query or form args keep a member named `__proto__` as an own member: `__proto__=x&__proto__=y` no longer re-parents the args record onto the request's list (RULEBOOK 19.7).

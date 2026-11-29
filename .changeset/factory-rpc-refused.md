---
"@abide/abide": patch
---

A server file exporting an `Rpc` a function of the app's returned — `export const save = make(…)` where `make` calls `rpc.POST` — or a member of an `Rpc`'s face — `export const write = kept.set` — is now refused at build and by `abide check`, naming the export and the fix: `rpc(…)` / `rpc.X(…)` at the export, or the `rpc` over the source exported and its member reached through it. Before, either answered at no address (RULEBOOK 16.124).

---
"@abide/abide": patch
---

A server file exporting an `Rpc` a function of the app's returned — `export const save = make(…)` where `make` calls `rpc.POST` — is now refused at build and by `abide check`, naming the export and asking for `rpc(…)` / `rpc.X(…)` at the export. Before, it answered at no address and its browser import was refused as if it were no `rpc` at all (RULEBOOK 16.124).

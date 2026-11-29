---
"@abide/abide": minor
---

An `Rpc`'s type now names its verb: `rpc.POST(…)` answers an `Rpc` whose `method` is `'POST'`, `rpc(…)` one whose `method` is the verb it derives or the one `methods` names, and `methods` is typed as the verbs it answers. Each member of a source's face — a ledger's `append`, a job's `run`, a pipe's `push`, a table's `upsert`, `update` and `delete`, a held value's `set` and `patch`, a memo's `refresh` — carries the verb it is sent with as its `method`, in its type and on the value, on the server and on a browser's copy (RULEBOOK 16.117). `abide check` reads the verb off that type, so it now also warns on a mutation called through a factory, on a face member like `notes.append(…)` in a `reactive` body, and on a mutation in a template expression, an `{#if}` arm or a `{#for}` row (RULEBOOK 38.238).

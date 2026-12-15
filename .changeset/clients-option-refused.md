---
'@abide/abide': patch
---

An `rpc` whose options still name the removed `clients` is a build error, and an `abide check` error, naming `publish: { mcp, cli, openapi }` (RULEBOOK 20.24). Before, the checker said only that no overload matched, and `abide build` built the handler listed on every surface `clients` had kept it off.

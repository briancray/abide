---
'@abide/abide': minor
---

`rpc`'s `clients` option is now `publish: { mcp, cli, openapi }`, and the `Clients` type is `Publish`. `ui` is gone: a page is handed a wrapper only for a handler it imports, and importing one is no longer refused, since that refusal never stopped a call to the handler's address (RULEBOOK 20.3). Every `GET` an app mounts can be followed over the mux, as the SSE follow and `abide watch` already could. RULEBOOK 20.4 is deleted and 20.5–20.24 are now 20.4–20.23.

Rename `clients:` to `publish:` and drop any `ui` key.

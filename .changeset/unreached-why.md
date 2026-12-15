---
'@abide/abide': patch
---

A call through `handler.at`, a relayed `src/web` rpc or `principal.at()` that reaches no server still refuses with `HttpError` 503, and its message now names the URL called and why it was not reached, rather than `Service Unavailable` alone (16.142).

---
"@abide/abide": minor
---

A `watch` a component opens no longer runs while a server renders that component — neither its first run nor a rerun, and the stop it hands back does nothing (RULEBOOK 12.19). It runs once the component is in a DOM: in the browser after hydration, and under `mount`, inside `App.run` included, so a browser-only effect needs no `isServer()` guard. A `watch` anywhere else on a server — at module level, in a handler, a job or `App.run` code outside a render — still reruns and is stopped at its scope's teardown (12.5). `s.watch` follows `watch` (12.9). A watch the component's setup only reaches — opened by a `memo` or `reactive` body as it runs, a handler's among them, or by a `readable()` stream — is not the component's, and runs in the server's render as before (12.20).

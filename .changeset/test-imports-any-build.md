---
'@abide/abide': patch
---

A test under `@abide/abide/test` imports a `.abide` of any build of the app — a component under `src/web/` in an app whose tests run under the Mac build is imported at the top of its test, with no `createApp({ build: 'web' })` and dynamic import first. A file both builds compile is still the default build's compile, and `build()` still answers the default build (RULEBOOK 38.109).

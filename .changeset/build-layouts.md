---
'@abide/abide': minor
---

A `layout.abide` or `error.abide` under `src/native/` or `src/web/` now stands inside the one at the same route outside both, instead of being refused as a second layout (RULEBOOK 35.25). The native build renders the shared layout around its own, and tries its own error page first. Two layouts at one route in the same tree are still refused. Hooks at one route run the shared file's before the build directory's, so a native layout's `onConfig` merges over the root's (RULEBOOK 37.7). Only the outermost layout at `/` writes `<html>`.

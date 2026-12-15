---
'@abide/abide': patch
---

Under `abide dev` serving both builds, the Mac build's stand-in for an rpc file of `src/web/` reaches the web build that same `abide dev` serves rather than `APP_URL`, so a dev session never writes to the deployed app; `APP_URL` reads as configured everywhere else (RULEBOOK 16.141). Under `abide dev --macos` alone, a stand-in refuses an `APP_URL` off this machine, as under `bun test` (16.140).

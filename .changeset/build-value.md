---
'@abide/abide': minor
---

`build()` from `@abide/abide` answers which build the running code was made for, `'native'` or `'web'`, on the server and in the browser alike (RULEBOOK 38.276). The server reads the build it booted, and a browser bundle has it written in when the bundle is made. `abide check` now checks every build the app has, the same builds `abide build` makes, and reports a finding both builds make once (RULEBOOK 38.267). Plain `abide`, `abide run` and `abide openapi` now use the native build where the app has `src/native/`, as `createApp` and `abide routes` already did; pass `--web` for the web build (RULEBOOK 38.268, 38.277).

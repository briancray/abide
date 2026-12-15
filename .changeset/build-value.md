---
'@abide/abide': minor
---

`build()` from `@abide/abide` answers which build the running code was made for, `'macos'` or `'web'`, on the server and in the browser alike (RULEBOOK 38.274). The server reads the build it booted, and a browser bundle has it written in when the bundle is made. `abide check` checks every build the app has, the same builds `abide build` makes, and reports a finding both builds make once (38.266). Plain `abide`, `abide run`, `abide openapi`, `abide routes` and `createApp` use the Mac build where the app has `src/macos/`; pass `--web` for the web build (38.267, 38.267).

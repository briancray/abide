---
'@abide/abide': patch
---

`abide routes --macos` and `abide routes --web` now list the routes of the build each flag names; with neither flag, the command lists the default build. Before this, both flags printed the default build's routes. In the Mac build's listing, a `src/web/` rpc file that the Mac build relays is now marked `(relayed to the web build)`, and in `--json` it is `kind: 'relayed'` with `relayedTo` (38.329).

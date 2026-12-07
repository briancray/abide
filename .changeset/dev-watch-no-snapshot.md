---
"@abide/abide": patch
---

`abide dev` and `abide lsp` no longer stat every file under the app — `node_modules` included — when they start watching: a file heard for the first time is a change only where its change time is after the watch began, so a file a build copied is still no change, and an install or a save still is.

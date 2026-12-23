---
'@abide/abide': minor
---

The Mac app opens the page a URL names. Register a scheme with `CFBundleURLTypes` in `src/macos/lib/Info.plist`, and `notes:///notes/7` brings the app's window to the front on `/notes/7`, whether the app was running or the link launched it (RULEBOOK 38.355). A link reaches the app's own pages alone: never another origin, nor an address under `/__abide` (38.356).

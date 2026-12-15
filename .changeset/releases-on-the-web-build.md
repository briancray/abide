---
'@abide/abide': minor
---

The app keeps its native app's releases. `abide build --native --publish` sends the signed update to `APP_URL`'s `/__abide/releases`, carrying the seal `signin` kept (38.292); the server keeps it under `APP_DATA_DIR`, only forward and only with the zip the feed names (38.293), answers the feed and the zip below `/__abide/releases`, and answers `/__abide/install` with a script that checks the zip's digest and installs the `.app` (38.294) — each a 404 until something is kept (38.296). The native app checks `APP_URL`'s releases for updates where `onLauncher` names no `update` (38.295), sending the kept seal.

Migration: an app that served its own update feed and install script can drop them, set `APP_URL` in the native build, and release with `abide build --native --publish`. Who may send, read or install stays the app's middleware.

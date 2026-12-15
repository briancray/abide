---
'@abide/abide': minor
---

The app keeps its native app's releases. `abide build --macos --publish` sends the signed update to `APP_URL`'s `/__abide/releases`, carrying the seal `login` kept (38.290, 38.292); the server keeps it only from a caller the app's new `onRelease` hook lets send one — nobody where none is filed (38.324) — and only where its feed is signed by the key `APP_RELEASE_KEY` names (38.325), under `APP_DATA_DIR`, only forward and only with the zip the feed names (38.293), answers the feed and the zip below `/__abide/releases`, and answers `/__abide/install` with a script that checks the zip's digest and installs the `.app` (38.294) — each a 404 until something is kept (38.296). The native app checks `APP_URL`'s releases for updates where `onLauncher` names no `update` (38.295), sending the kept seal.

Migration: an app that served its own update feed and install script can drop them, set `APP_URL` in the Mac build (`.env.macos`), file `onRelease` in the web build naming who may publish, set the web build's `APP_RELEASE_KEY` to the public key `abide build --macos --publish` prints when refused, and release with `abide build --macos --publish`. Who may read or install stays the app's middleware.

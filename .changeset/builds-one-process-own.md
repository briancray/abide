---
'@abide/abide': patch
---

Both builds booted in one process: the first one booted goes on answering as its own build once the other boots — its `build()`, its `onConfig` defaults, its `onPrincipal` and `onStop`, and its mount — read off the app answering the scope rather than the build entered last (42.24, 38.274, 27.9). `health` is resolved per request, so an `onHealth` report is read on every call rather than once for the process (11.32).

---
'@abide/abide': patch
---

A `.swift` import whose Apple API answers on the main thread — `CLGeocoder`, `PHImageManager` with `isSynchronous = false`, a main-queue or main-run-loop callback — now settles under `abide dev` and `start`, where bun's own loop holds the main thread: while a Swift call is outstanding the bridge runs a pass of the main run loop every 5 ms, and does nothing in the native window, where AppKit serves it (38.256).

A public function isolated to a global actor — `@MainActor`, or one the app declares with `@globalActor` — is now imported like any other and runs on that actor, the main actor on the main thread (38.257). A synchronous one used to stop the whole Swift bridge from compiling, so every `.swift` import in the app failed with it.

---
'@abide/abide': patch
---

`abide build --macos --headless` refuses where the app has libraries under `src/macos/lib` (a Swift package's `Package.swift` or a prebuilt `Contents/Frameworks`), naming `abide build --macos`: they load only from a `.app`'s `Contents/Frameworks`, which an executable has none of (38.323). Before, the executable was written carrying none of them.

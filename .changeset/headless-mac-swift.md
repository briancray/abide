---
'@abide/abide': patch
---

`abide build --macos --headless` refuses where the app has Swift under `src/macos/lib` (a `Package.swift` or `Contents/Frameworks`), naming `abide build --macos`: Swift's libraries load only from a `.app`'s `Contents/Frameworks`, which an executable has none of (38.323). Before, the executable was written carrying none of them.

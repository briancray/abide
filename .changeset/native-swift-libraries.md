---
"@abide/abide": minor
---

`abide native` copies `src/native/Contents/` into the `.app`, builds the Swift package `src/native/Package.swift` declares into its `Frameworks`, and signs every nested library and bundle before the app; `APP_LIBRARY_DIR` names that `Frameworks` inside the `.app`, and under `abide dev` a directory holding the same libraries, rebuilt only when `src/native` changes

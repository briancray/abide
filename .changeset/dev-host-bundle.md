---
'@abide/abide': minor
---

`abide dev` on macOS runs the app (and, with `--native`, its window) as a generated bundle carrying `src/native/Info.plist`, responsible for itself rather than for the terminal, so privacy prompts such as Photos appear in dev as they do in the built `.app`. Applies under `--native`, or wherever the app has a Swift package or prebuilt frameworks (38.264).

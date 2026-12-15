---
'@abide/abide': minor
---

`abide build` and `abide dev` take one flag per platform directory — `--web`, `--macos`, `--visionos` — and with none build every platform the app has that this machine can make, passing over the rest with a warning. `abide build --visionos` writes a visionOS app that opens the web build's `APP_URL` in its window, built for the Simulator, or for the device where `ABIDE_SIGN_IDENTITY` and `ABIDE_PROVISIONING_PROFILE` are set; `abide dev --visionos` runs it in the Simulator against the dev server. `--target` takes several platforms comma-separated, and `--platforms` is refused naming it.

Migration: `--platforms a,b` becomes `--target a,b`.

---
'@abide/abide': minor
---

`abide build` writes each build as one standalone executable (RULEBOOK 38.10): every platform the app has that this machine can make, or the ones `--web`, `--macos` and `--visionos` name (38.270), into `dist/` beside the app by default (38.46) — the web build at `dist/web/<name>`, the Mac app at `dist/macos/<Name>.app` with its `updates` beside it, and under `--macos --headless` the Mac build's executable with no window at `dist/macos/<name>` (38.271). `abide compile`, `abide native` and `abide start` are gone; each is refused, naming what replaced it (38.273). The unbundled build still goes to `.abide/<build>/`, which `abide` with no command and `createApp` serve.

Migration:

- `abide compile` → `abide build --web` (the executable is `dist/web/<name>`, not `./<name>`); `--target` and the old `--platforms` both become `--target`, which takes several platforms comma-separated
- `abide start` → `./dist/web/<name> start`, or `abide` with no command to serve the build from the source tree
- `abide native` → `abide build --macos` (the `.app` is `dist/macos/<Name>.app`, and `--out` names the directory, not the `.app`)
- add `dist` to `.gitignore` and `.dockerignore`; a Dockerfile runs `abide build --web` and copies `dist/web/<name>` out of its build stage

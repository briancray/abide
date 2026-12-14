---
'@abide/abide': minor
---

`abide build` writes each build as one standalone executable (RULEBOOK 38.10): every build the app has, or the ones `--native` and `--web` name (38.272), into `dist/` beside the app by default (38.46) — the web build at `dist/web/<name>`, the native app at `dist/native/<Name>.app` with its `updates` beside it, and under `--native --headless` the native build's executable with no window at `dist/native/<name>` (38.273). `abide compile`, `abide native` and `abide start` are gone; each is refused, naming what replaced it (38.275). The unbundled build still goes to `.abide/<build>/`, which `abide` with no command and `createApp` serve.

Migration:

- `abide compile` → `abide build --web` (the executable is `dist/web/<name>`, not `./<name>`)
- `abide start` → `./dist/web/<name> start`, or `abide` with no command to serve the build from the source tree
- `abide native` → `abide build --native` (the `.app` is `dist/native/<Name>.app`, and `--out` names the directory, not the `.app`)
- add `dist` to `.gitignore` and `.dockerignore`; a Dockerfile copies `dist/web/<name>` out of its build stage

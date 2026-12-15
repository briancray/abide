---
'@abide/abide': minor
---

`abide dev` with no `--macos`, `--web` or `--visionos` serves every build the app has, each on its own port: the web build where it always was, and the Mac build in its window on the next free port above it (RULEBOOK 38.268, 38.275). A save under `src/web/` or `src/macos/` reloads only that build. `--headless` serves the Mac build with no window (38.258); off macOS, serving it without `--headless` is refused naming `abide dev --web` (38.258). In dev the Mac build runs as an app of its own, named with ` Dev` after its name, with its own data folder and bundle identifier, so it never shares data with the installed app (38.276). A `.env.macos` or `.env.web` beside `.env` is read over `.env` in that build, but never over a value the process was started with (27.17).

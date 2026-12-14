---
'@abide/abide': minor
---

`abide dev` with no `--native` or `--web` now serves every build the app has, each on its own port: the web build where it always was, and the native build in its window on the next free port above it (RULEBOOK 38.269, 38.278). A save under `src/web/` or `src/native/` reloads only that build. Off macOS, serving the native build needs `--headless`; otherwise `abide dev` refuses and names `abide dev --web` (RULEBOOK 38.263). In dev the native build runs as an app of its own, named with ` Dev` after its name, with its own data folder and bundle identifier, so it never shares data with the installed app (RULEBOOK 38.279). A `.env.native` or `.env.web` beside `.env` is read over `.env` in that build, but never over a value the process was started with (RULEBOOK 27.17).

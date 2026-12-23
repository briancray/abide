---
'@abide/abide': minor
---

`src/linux/` is a build of its own, beside `src/web/` and `src/macos/`: the app on a Linux machine its owner runs, with no window. `abide build --linux` writes `linux/<name>`, for Linux from any machine and for the architectures `--target` names (RULEBOOK 38.354); `abide dev --linux` serves it, and `abide dev` serves it beside the others. `build()` answers `'linux'` in it, `.env.linux` is read over `.env`, and `APP_URL` names the website it calls: an rpc file of `src/web/` it imports is called there, and `principal.at` reads who it is there. An app that ran `abide build --macos --headless --target linux-x64` for this can move to it, sharing code with the Mac app outside both directories. That command still works.

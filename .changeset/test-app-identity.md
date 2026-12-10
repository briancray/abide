---
'@abide/abide': patch
---

Under `bun test` with `@abide/abide/test` preloaded, `config` now derives `APP_NAME`, `APP_VERSION` and `APP_DATA_DIR` from the app's `package.json` before the first test, as `createApp` does (RULEBOOK 38.224). Outside `createApp` they used to derive from no package, so `APP_DATA_DIR` named an `app` folder and `database()` opened a different file there than inside `createApp` — and, since a worker thread is handed its caller's config (55.15), a different file than the thread wrote to.

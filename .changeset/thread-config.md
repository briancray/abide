---
'@abide/abide': patch
---

A worker file's thread now reads the `config` its call was made under, and under `bun test` opens the caller's `database` scratch file (RULEBOOK 55.15, 55.16). It used to resolve its own configuration without the app's `onConfig` or `package.json`, so `APP_DATA_DIR`, and with it `database()`, could name a different file. A configuration the thread cannot be handed rejects the call, naming the field (55.17).

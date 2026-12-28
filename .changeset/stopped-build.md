---
'@abide/abide': patch
---

Once an app `createApp` booted has stopped, or its boot has thrown, `build()`, `config` and the values its `.env.<build>` set go back to those of the app booted last of the ones still up, or, with none up, to what stood before the first boot (RULEBOOK 42.28). A test file that reads `config` without booting an app no longer depends on which file ran before it.

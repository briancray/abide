---
"@abide/harness": patch
---

the preload's DOM names the platform the process runs on in `navigator.userAgent`, so `mod` binds the same key in a test's server half and its DOM half — inside `App.run` as outside it (RULEBOOK 43.53)

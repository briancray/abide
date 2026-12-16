---
'@abide/abide': patch
---

`abide dev`'s ` Dev` name and data folder follow `ABIDE_DEV` as the process started with it (RULEBOOK 38.335). A test that set `ABIDE_DEV=1` after a database opened moved `APP_DATA_DIR` for every worker thread it started after, so a worker wrote one file while the test read another. `dev()` still answers at each call (38.327).

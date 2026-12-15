---
'@abide/abide': patch
---

A segment naming a matcher in a file under `src/web/` or `src/macos/` now finds the param file beside it in that directory, or in a directory above it (23.26). Before this, the lookup searched the directory the file is placed at with the platform directory dropped, so `abide check` refused a matcher sitting right beside the segment.

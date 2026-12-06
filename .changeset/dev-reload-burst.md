---
"@abide/abide": patch
---

`abide dev` reloads a page once for a burst of saves — a formatter's pass, a tool writing several files — rather than once per file, waiting 150 ms for the tree to settle where it waited 25, and no longer reloads for a file a build only read: an event that leaves a file's modification time and size as they were is not a change.

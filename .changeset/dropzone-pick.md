---
'@abide/abide': patch
---

A pick through `dropzone`'s `input` is now taken straight from the input's `files` (RULEBOOK 53.57). It used to copy them into a `new DataTransfer()` first, and a DOM's `DataTransfer` takes only that DOM's own `File`. Under the test DOM, a `File` built from `Bun.file(...)` is not one of those, so `add` threw inside the change listener, the DOM reported the error to the console, and `onfiles` never ran.

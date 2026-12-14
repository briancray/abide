---
'@abide/abide': minor
---

An import of a file under `src/native/` or `src/web/` from a file outside that directory is a build error and an `abide check` finding, naming both files (RULEBOOK 23.38). A shared file reaching into one build's directory would pull in a file the other build doesn't have, and a native file reaching into `src/web/` the same from the other side. Move what both builds need outside `src/native/` and `src/web/`.

A Swift file is now imported only from under `src/native/`, since only the native build carries the package. `abide dev --native --headless` serves the native build with no window on it (RULEBOOK 38.271), and `abide compile --native` makes the native build's executable with no window (RULEBOOK 38.268).

---
'@abide/abide': patch
---

`bun run typecheck`, stock `tsc --runExternalCode` and an editor's TypeScript report the same type errors in a `.abide` that `abide check` does. A reactive value nested in a type, a `bind:` path, a generic component and a narrowed read were each reported as errors where nothing was wrong. An error in an attribute with text and a slot (`class="row {tone}"`) is now placed on its own column (38.346, 38.351).

---
"@abide/abide": minor
---

**BREAKING:** `abide upgrade` and its `--from` flag are gone, and its migrations with them. To move an app to a new release, read each BREAKING entry of this changelog past the release you left, change what it names, then run `abide check` and the tests. For a `pipe` imported from another file, that includes each call: `enrich(id, signal)` is `enrich(id, { signal })`

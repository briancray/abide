---
"@abide/abide": patch
---

`abide check` warns on a slot, attribute, `{#if}` condition or `{#for}` subject that may be a promise, which a template writes as `[object Promise]` rather than awaiting (38.242)

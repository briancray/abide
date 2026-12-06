---
"@abide/abide": patch
---

A `raw()` slot in a `{#for}` row kept by its place now renders the row's new item when the item at that place changes; it kept the markup of the item it was first drawn with (32.118).

---
"@abide/abide": patch
---

A `table`'s `writable` commits through the table's own `upsert`: a streamed row carrying no value for its key is refused rather than inserted as a new row, and each commit refreshes the table's `rpc` at once rather than on the watch's next look (RULEBOOK 47.27, 47.30, 47.31).

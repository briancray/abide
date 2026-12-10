---
'@abide/abide': patch
---

A call of a table's `rpc` answers every commit made to the table before it, on any connection — a raw statement on the app's own, or a worker thread's — rather than the answer it held until the watch's next 50 ms look; and it begins that look again where the app's stop ended it, so a browser following the table hears the next commit without another call (RULEBOOK 47.59).

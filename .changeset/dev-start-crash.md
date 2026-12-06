---
"@abide/abide": patch
---

`abide dev` no longer restarts an app that dies before it is ready over and over — each death reloaded every open tab, so a page refreshed rapid-fire and never finished. It waits for the next save and answers every request with why meanwhile (38.41). Run from a checkout of abide rather than an install, it also rebuilds when abide's own source changes (38.221).

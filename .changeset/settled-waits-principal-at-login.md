---
'@abide/abide': patch
---

`settled()` waits on a `principal.at().login()` or `clear()` a click started: every member of `principal.at(url)` is busy for the whole of the call (RULEBOOK 26.37), and a refused one still reads the document again before it rejects (26.35).
